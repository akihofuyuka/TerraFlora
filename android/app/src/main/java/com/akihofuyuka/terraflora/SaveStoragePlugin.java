package com.akihofuyuka.terraflora;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import okhttp3.Credentials;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import rikka.shizuku.Shizuku;

@CapacitorPlugin(name = "SaveStorage")
public class SaveStoragePlugin extends Plugin {

    private static final int IO_BUFFER_SIZE = 32 * 1024;
    private static final int SHIZUKU_CHUNK_SIZE = 256 * 1024;
    private static final String SHIZUKU_PKG = "moe.shizuku.privileged.api";
    private static final String TMP_SUFFIX = ".terraflora.tmp";
    private static final String GLOBAL_BASE = "/storage/emulated/0/Android/data/com.and.games505.TerrariaPaid";
    private static final String CN_BASE = "/storage/emulated/0/Android/data/com.xd.terraria";
    private static final int INCOMING_HEAD_BYTES = 64 * 1024;
    private static final long INCOMING_CLEANUP_MS = 60 * 60 * 1000L;
    private static final String INCOMING_SUBDIR = "incoming";
    private static final long SHARE_CLEANUP_MS = 24 * 60 * 60 * 1000L;
    private static final String SHARE_SUBDIR = "shared_saves";
    private static final Object INCOMING_LOCK = new Object();
    private static final Object COPY_LOCK = new Object();
    private static volatile IncomingStage activeIncoming;
    private static final Map<String, IncomingStage> stagedIncomingMap = new ConcurrentHashMap<>();
    private static final AtomicBoolean updateDownloadRunning = new AtomicBoolean(false);
    private static volatile File pendingInstallApk = null;

    private static final class IncomingStage {
        final String id;
        final String fileName;
        String kind;
        final File tempFile;
        final CountDownLatch doneLatch = new CountDownLatch(1);
        volatile long size = 0L;
        volatile String headBase64 = "";
        volatile String error = null;

        IncomingStage(String id, String fileName, String kind, File tempFile) {
            this.id = id;
            this.fileName = fileName;
            this.kind = kind;
            this.tempFile = tempFile;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicInteger nextShizukuReqCode = new AtomicInteger(2100);
    private final Map<Integer, PluginCall> pendingShizukuPermCalls = new ConcurrentHashMap<>();
    private final Object shizukuLock = new Object();

    private volatile IShizukuFileService shizukuService;
    private volatile CountDownLatch bindLatch;
    private boolean listenerRegistered = false;

    private final Shizuku.OnRequestPermissionResultListener shizukuPermListener = (requestCode, grantResult) -> {
        PluginCall pending = pendingShizukuPermCalls.remove(requestCode);
        if (pending != null) {
            pending.resolve(new JSObject().put("granted", grantResult == PackageManager.PERMISSION_GRANTED));
        }
    };

    private final ServiceConnection shizukuConn = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder binder) {
            shizukuService = IShizukuFileService.Stub.asInterface(binder);
            CountDownLatch latch = bindLatch;
            if (latch != null) latch.countDown();
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            shizukuService = null;
        }
    };

    @Override
    public void load() {
        super.load();
        if (!listenerRegistered) {
            Shizuku.addRequestPermissionResultListener(shizukuPermListener);
            listenerRegistered = true;
        }
        Context ctx = getContext();
        if (ctx != null) {
            cleanupOldShareFiles(new File(ctx.getCacheDir(), SHARE_SUBDIR));
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (listenerRegistered) {
            Shizuku.removeRequestPermissionResultListener(shizukuPermListener);
            listenerRegistered = false;
        }
        try {
            if (shizukuService != null && Shizuku.pingBinder()) {
                Shizuku.unbindUserService(buildUserServiceArgs(), shizukuConn, true);
            }
        } catch (Throwable ignored) {
            // 忽略销毁阶段解绑异常
        }
        shizukuService = null;
        pendingShizukuPermCalls.clear();
        super.handleOnDestroy();
    }

    private Shizuku.UserServiceArgs buildUserServiceArgs() {
        return new Shizuku.UserServiceArgs(new ComponentName(getContext(), ShizukuFileService.class))
            .daemon(false)
            .processNameSuffix("shizuku_fs")
            .debuggable(BuildConfig.DEBUG)
            .version(BuildConfig.VERSION_CODE);
    }

    private boolean isShizukuInstalled() {
        try {
            getContext().getPackageManager().getPackageInfo(SHIZUKU_PKG, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isShizukuRunning() {
        try {
            return Shizuku.pingBinder();
        } catch (Throwable e) {
            return false;
        }
    }

    private boolean isShizukuGranted() {
        try {
            return isShizukuRunning()
                && !Shizuku.isPreV11()
                && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable e) {
            return false;
        }
    }

    private IShizukuFileService requireShizukuService() throws Exception {
        if (!isShizukuRunning()) {
            throw new IllegalStateException("[TF_ERR:SHIZUKU_NOT_RUNNING]");
        }
        if (Shizuku.isPreV11()) {
            throw new IllegalStateException("[TF_ERR:SHIZUKU_PRE_V11]");
        }
        if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
            throw new IllegalStateException("[TF_ERR:SHIZUKU_NOT_GRANTED]");
        }
        synchronized (shizukuLock) {
            IShizukuFileService existing = shizukuService;
            if (existing != null && existing.asBinder().pingBinder()) {
                return existing;
            }
            shizukuService = null;
            CountDownLatch latch = new CountDownLatch(1);
            bindLatch = latch;
            mainHandler.post(() -> {
                try {
                    Shizuku.bindUserService(buildUserServiceArgs(), shizukuConn);
                } catch (Throwable ignored) {
                    latch.countDown();
                }
            });
            boolean ok = latch.await(6, TimeUnit.SECONDS);
            bindLatch = null;
            if (!ok || shizukuService == null) {
                throw new IllegalStateException("[TF_ERR:SHIZUKU_TIMEOUT]");
            }
            return shizukuService;
        }
    }

    private static boolean isFsPath(String target) {
        return target != null && target.startsWith("/");
    }

    @PluginMethod
    public void getShizukuStatus(PluginCall call) {
        boolean running = isShizukuRunning();
        boolean granted = isShizukuGranted();
        boolean installed = running || isShizukuInstalled();
        call.resolve(
            new JSObject()
                .put("installed", installed)
                .put("running", running)
                .put("granted", granted)
        );
    }

    @PluginMethod
    public void requestShizukuPermission(PluginCall call) {
        if (!isShizukuRunning()) {
            call.reject("[TF_ERR:SHIZUKU_NOT_RUNNING]");
            return;
        }
        if (Shizuku.isPreV11()) {
            call.reject("[TF_ERR:SHIZUKU_PRE_V11]");
            return;
        }
        if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        int code = nextShizukuReqCode.incrementAndGet();
        pendingShizukuPermCalls.put(code, call);
        try {
            Shizuku.requestPermission(code);
        } catch (Throwable e) {
            pendingShizukuPermCalls.remove(code);
            call.reject("[TF_ERR:SHIZUKU_AUTH_FAILED] " + e.getMessage());
        }
    }

    @PluginMethod
    public void discoverSaveSources(PluginCall call) {
        String kind = call.getString("kind", "player");
        String subDir = "world".equals(kind) ? "Worlds" : "Players";
        boolean running = isShizukuRunning();
        boolean granted = isShizukuGranted();
        boolean installed = running || isShizukuInstalled();

        JSArray sources = new JSArray();
        if (granted) {
            try {
                IShizukuFileService svc = requireShizukuService();
                String globalPath = GLOBAL_BASE + "/" + subDir;
                if (svc.isDirectory(globalPath) || svc.isDirectory(GLOBAL_BASE)) {
                    sources.put(
                        new JSObject()
                            .put("id", "global")
                            .put("label", "国际服")
                            .put("path", globalPath)
                            .put("edition", "relogic")
                            .put("kindTag", "global")
                            .put("isCustom", false)
                    );
                }

                List<String> subDirs = svc.listSubDirs(CN_BASE);
                List<String> cnAccounts = new ArrayList<>();
                if (subDirs != null) {
                    for (String name : subDirs) {
                        if (name != null && name.matches("\\d+")) {
                            cnAccounts.add(name);
                        }
                    }
                }
                Collections.sort(cnAccounts);
                boolean multi = cnAccounts.size() > 1;
                for (String accountId : cnAccounts) {
                    sources.put(
                        new JSObject()
                            .put("id", "cn:" + accountId)
                            .put("label", multi ? "国服 · " + accountId : "国服")
                            .put("path", CN_BASE + "/" + accountId + "/" + subDir)
                            .put("edition", "xindong")
                            .put("kindTag", "cn")
                            .put("accountId", accountId)
                            .put("isCustom", false)
                    );
                }
            } catch (Exception ignored) {
                // Shizuku 未就绪时仅返回状态
            }
        }

        call.resolve(
            new JSObject()
                .put("sources", sources)
                .put("installed", installed)
                .put("running", running)
                .put("granted", granted)
        );
    }

    @PluginMethod
    public void listShizukuDir(PluginCall call) {
        String rawPath = call.getString("path", "/storage/emulated/0");
        String kind = call.getString("kind", "player");
        JSArray rawExts = call.getArray("extensions");
        List<String> filterExts = new ArrayList<>();
        if (rawExts != null) {
            for (int i = 0; i < rawExts.length(); i++) {
                String ext = rawExts.optString(i, "").trim().toLowerCase(Locale.ROOT);
                if (!ext.isEmpty()) {
                    filterExts.add(ext);
                }
            }
        }
        String defaultExt = "world".equals(kind) ? ".wld" : ("map".equals(kind) ? ".map" : ".plr");
        if (filterExts.isEmpty()) {
            filterExts.add(defaultExt);
        }
        boolean matchAllFiles = filterExts.contains("*");

        String dirPath = (rawPath == null || rawPath.trim().isEmpty()) ? "/storage/emulated/0" : rawPath.trim();
        while (dirPath.length() > 1 && dirPath.endsWith("/")) {
            dirPath = dirPath.substring(0, dirPath.length() - 1);
        }

        try {
            IShizukuFileService svc = requireShizukuService();
            if (!svc.isDirectory(dirPath)) {
                call.reject("[TF_ERR:DIR_NOT_ACCESSIBLE]");
                return;
            }

            List<String> subDirs = svc.listSubDirs(dirPath);
            List<String> sortedDirs = subDirs != null ? new ArrayList<>(subDirs) : new ArrayList<>();
            Collections.sort(sortedDirs, String.CASE_INSENSITIVE_ORDER);
            JSArray dirsArr = new JSArray();
            for (String d : sortedDirs) {
                dirsArr.put(d);
            }

            final class MatchedFile {
                final String name;
                final long size;
                final long modifiedMs;
                MatchedFile(String name, long size, long modifiedMs) {
                    this.name = name;
                    this.size = size;
                    this.modifiedMs = modifiedMs;
                }
            }

            int saveCount = 0;
            List<MatchedFile> matchedFiles = new ArrayList<>();
            List<String> files = svc.listFiles(dirPath);
            if (files != null) {
                for (String raw : files) {
                    if (raw == null) continue;
                    String[] parts = raw.split("\\|", 3);
                    if (parts.length < 3) continue;
                    long modifiedMs;
                    long size;
                    try {
                        modifiedMs = Long.parseLong(parts[0]);
                        size = Long.parseLong(parts[1]);
                    } catch (NumberFormatException ignored) {
                        continue;
                    }
                    String name = parts[2];
                    String lower = name.toLowerCase(Locale.ROOT);
                    if (lower.endsWith(TMP_SUFFIX)) {
                        continue;
                    }
                    boolean isAutoBak =
                        lower.endsWith(".terraflora.plr.bak")
                        || lower.endsWith(".terraflora.wld.bak")
                        || lower.endsWith(".terraflora.bak");
                    if (!isAutoBak && lower.endsWith(defaultExt)) {
                        saveCount++;
                    }
                    boolean matchesFilter = matchAllFiles;
                    if (!matchesFilter) {
                        for (String ext : filterExts) {
                            if (lower.endsWith(ext)) {
                                matchesFilter = true;
                                break;
                            }
                        }
                    }
                    if (matchesFilter) {
                        matchedFiles.add(new MatchedFile(name, size, modifiedMs));
                    }
                }
            }

            Collections.sort(matchedFiles, (a, b) -> {
                int cmp = Long.compare(b.modifiedMs, a.modifiedMs);
                return cmp != 0 ? cmp : a.name.compareToIgnoreCase(b.name);
            });

            JSArray filesArr = new JSArray();
            String prefix = "/".equals(dirPath) ? "/" : dirPath + "/";
            for (MatchedFile f : matchedFiles) {
                filesArr.put(
                    new JSObject()
                        .put("name", f.name)
                        .put("path", prefix + f.name)
                        .put("size", f.size)
                        .put("modifiedMs", f.modifiedMs)
                );
            }

            call.resolve(
                new JSObject()
                    .put("path", dirPath)
                    .put("dirs", dirsArr)
                    .put("files", filesArr)
                    .put("saveCount", saveCount)
            );
        } catch (Exception e) {
            call.reject("[TF_ERR:SHIZUKU_READ_DIR_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void pickSaveFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        String initialRel = call.getString("initialRelativePath", "");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && initialRel != null && !initialRel.isEmpty()) {
            Uri initialUri = Uri.parse(
                "content://com.android.externalstorage.documents/document/" + Uri.encode("primary:" + initialRel)
            );
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
        }
        startActivityForResult(call, intent, "onFolderPicked");
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        tryPersistPermission(treeUri, result.getData().getFlags());
        call.resolve(new JSObject().put("uri", treeUri.toString()).put("cancelled", false));
    }

    @PluginMethod
    public void checkFolderAccess(PluginCall call) {
        String uriStr = call.getString("uri", "");
        if (uriStr == null || uriStr.isEmpty()) {
            call.resolve(new JSObject().put("accessible", false).put("transientOffline", false));
            return;
        }
        if (isFsPath(uriStr)) {
            if (!isShizukuGranted()) {
                call.resolve(new JSObject().put("accessible", false).put("transientOffline", true));
                return;
            }
            try {
                IShizukuFileService svc = requireShizukuService();
                call.resolve(new JSObject().put("accessible", svc.isDirectory(uriStr)).put("transientOffline", false));
            } catch (Exception e) {
                call.resolve(new JSObject().put("accessible", false).put("transientOffline", true));
            }
            return;
        }
        try {
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            boolean ok = tree != null && tree.exists() && tree.canRead();
            call.resolve(new JSObject().put("accessible", ok).put("transientOffline", false));
        } catch (Exception e) {
            call.resolve(new JSObject().put("accessible", false).put("transientOffline", false));
        }
    }

    @PluginMethod
    public void listSavesIn(PluginCall call) {
        String uriStr = call.getString("uri", "");
        if (uriStr == null || uriStr.isEmpty()) {
            call.resolve(new JSObject().put("entries", new JSArray()));
            return;
        }
        String rawSubDir = call.getString("subDir");
        String subDir = "";
        if (rawSubDir != null && !rawSubDir.trim().isEmpty()) {
            subDir = sanitizeSingleSegment(rawSubDir);
            if (subDir.isEmpty()) {
                call.reject("[TF_ERR:INVALID_SUBDIR_NAME]");
                return;
            }
        }
        if (isFsPath(uriStr)) {
            try {
                IShizukuFileService svc = requireShizukuService();
                String trimmed = uriStr.replaceAll("/+$", "");
                if (!subDir.isEmpty()) {
                    trimmed = trimmed + "/" + subDir;
                }
                if (!svc.isDirectory(trimmed)) {
                    if (!svc.exists(trimmed)) {
                        int slash = trimmed.lastIndexOf('/');
                        String parent = slash > 0 ? trimmed.substring(0, slash) : "";
                        if (!parent.isEmpty() && svc.isDirectory(parent)) {
                            call.resolve(new JSObject().put("entries", new JSArray()));
                            return;
                        }
                    }
                    call.reject("[TF_ERR:DIR_NOT_READABLE|" + uriStr + "]");
                    return;
                }
                String base = trimmed;
                JSArray entries = new JSArray();
                List<String> rows = svc.listFiles(base);
                if (rows != null) {
                    for (String row : rows) {
                        String[] parts = row.split("\\|", 3);
                        if (parts.length < 3) continue;
                        long modifiedMs = Long.parseLong(parts[0]);
                        long size = Long.parseLong(parts[1]);
                        String name = parts[2];
                        entries.put(
                            new JSObject()
                                .put("name", name)
                                .put("path", base + "/" + name)
                                .put("size", size)
                                .put("modifiedMs", modifiedMs)
                        );
                    }
                }
                call.resolve(new JSObject().put("entries", entries));
            } catch (Exception e) {
                call.reject("[TF_ERR:SHIZUKU_READ_DIR_FAILED] " + e.getMessage(), e);
            }
            return;
        }
        try {
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (tree == null || !tree.exists() || !tree.canRead()) {
                call.reject("[TF_ERR:DIR_ACCESS_REVOKED]");
                return;
            }
            DocumentFile targetDir = tree;
            if (!subDir.isEmpty()) {
                DocumentFile sub = tree.findFile(subDir);
                if (sub == null || !sub.exists() || !sub.isDirectory() || !sub.canRead()) {
                    call.resolve(new JSObject().put("entries", new JSArray()));
                    return;
                }
                targetDir = sub;
            }
            JSArray entries = new JSArray();
            for (DocumentFile child : targetDir.listFiles()) {
                if (!child.isFile()) continue;
                String name = child.getName();
                if (name == null || name.isEmpty()) continue;
                JSObject item = new JSObject();
                item.put("name", name);
                item.put("path", child.getUri().toString());
                item.put("size", Math.max(0L, child.length()));
                item.put("modifiedMs", Math.max(0L, child.lastModified()));
                entries.put(item);
            }
            call.resolve(new JSObject().put("entries", entries));
        } catch (Exception e) {
            call.reject("[TF_ERR:DIR_READ_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void readSaveBytes(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("[TF_ERR:MISSING_FILE_URI]");
            return;
        }
        Integer maxBytes = call.getInt("maxBytes", 0);
        int limit = maxBytes != null && maxBytes > 0 ? maxBytes : 0;
        try {
            byte[] data = isFsPath(uriStr)
                ? readShizukuBytes(requireShizukuService(), uriStr, limit)
                : readUriBytes(Uri.parse(uriStr), limit);
            call.resolve(new JSObject().put("base64", Base64.encodeToString(data, Base64.NO_WRAP)));
        } catch (Exception e) {
            call.reject("[TF_ERR:READ_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeSaveBytes(PluginCall call) {
        String uriStr = call.getString("uri");
        String b64 = call.getString("base64");
        boolean backup = Boolean.TRUE.equals(call.getBoolean("backup", true));
        if (uriStr == null || uriStr.isEmpty() || b64 == null) {
            call.reject("[TF_ERR:MISSING_WRITE_PARAMS]");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (isFsPath(uriStr)) {
                String backupPath = writeShizukuAtomic(requireShizukuService(), uriStr, bytes, backup);
                JSObject out = new JSObject().put("path", uriStr);
                if (backupPath != null) out.put("backupPath", backupPath);
                call.resolve(out);
                return;
            }
            writeUriBytes(Uri.parse(uriStr), bytes);
            call.resolve(new JSObject().put("path", uriStr));
        } catch (Exception e) {
            call.reject("[TF_ERR:WRITE_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    private String sanitizeSingleSegment(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed)) return "";
        if (trimmed.contains("/") || trimmed.contains("\\") || trimmed.contains("\0")) return "";
        return trimmed;
    }

    @PluginMethod
    public void upsertChildInTree(PluginCall call) {
        String treeUriStr = call.getString("treeUri");
        String fileName = call.getString("fileName");
        String rawSubDir = call.getString("subDir");
        String b64 = call.getString("base64");
        if (treeUriStr == null || treeUriStr.isEmpty() || fileName == null || fileName.isEmpty() || b64 == null) {
            call.reject("[TF_ERR:MISSING_DIR_WRITE_PARAMS]");
            return;
        }
        String subDir = "";
        if (rawSubDir != null && !rawSubDir.trim().isEmpty()) {
            subDir = sanitizeSingleSegment(rawSubDir);
            if (subDir.isEmpty()) {
                call.reject("[TF_ERR:INVALID_SUBDIR_NAME]");
                return;
            }
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (isFsPath(treeUriStr)) {
                String baseDir = treeUriStr.replaceAll("/+$", "");
                if (!subDir.isEmpty()) {
                    baseDir = baseDir + "/" + subDir;
                }
                String targetPath = baseDir + "/" + fileName;
                writeShizukuAtomic(requireShizukuService(), targetPath, bytes, false);
                call.resolve(new JSObject().put("uri", targetPath).put("name", fileName));
                return;
            }
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(treeUriStr));
            if (tree == null || !tree.exists() || !tree.canWrite()) {
                call.reject("[TF_ERR:DIR_NO_WRITE_PERMISSION]");
                return;
            }
            DocumentFile targetDir = tree;
            if (!subDir.isEmpty()) {
                DocumentFile sub = tree.findFile(subDir);
                if (sub == null || !sub.exists()) {
                    sub = tree.createDirectory(subDir);
                }
                if (sub == null || !sub.isDirectory() || !sub.canWrite()) {
                    call.reject("[TF_ERR:CREATE_SUBDIR_FAILED|" + subDir + "]");
                    return;
                }
                targetDir = sub;
            }
            DocumentFile target = targetDir.findFile(fileName);
            if (target == null || !target.exists()) {
                target = targetDir.createFile("application/octet-stream", fileName);
            }
            if (target == null) {
                call.reject("[TF_ERR:CREATE_FILE_FAILED|" + fileName + "]");
                return;
            }
            writeUriBytes(target.getUri(), bytes);
            call.resolve(
                new JSObject()
                    .put("uri", target.getUri().toString())
                    .put("name", target.getName() != null ? target.getName() : fileName)
            );
        } catch (Exception e) {
            call.reject("[TF_ERR:WRITE_DIR_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void renameUri(PluginCall call) {
        String uriStr = call.getString("uri");
        String newName = call.getString("newName");
        if (uriStr == null || uriStr.isEmpty() || newName == null || newName.isEmpty()) {
            call.reject("[TF_ERR:MISSING_RENAME_PARAMS]");
            return;
        }
        try {
            if (isFsPath(uriStr)) {
                int slash = uriStr.lastIndexOf('/');
                String parent = slash >= 0 ? uriStr.substring(0, slash) : "";
                String newPath = parent + "/" + newName;
                IShizukuFileService svc = requireShizukuService();
                if (!svc.renameTo(uriStr, newPath)) {
                    call.reject("[TF_ERR:RENAME_FAILED]");
                    return;
                }
                call.resolve(new JSObject().put("uri", newPath).put("name", newName));
                return;
            }
            Uri uri = Uri.parse(uriStr);
            Uri renamed = DocumentsContract.renameDocument(getContext().getContentResolver(), uri, newName);
            if (renamed == null) {
                call.reject("[TF_ERR:RENAME_FAILED]");
                return;
            }
            call.resolve(new JSObject().put("uri", renamed.toString()).put("name", newName));
        } catch (Exception e) {
            call.reject("[TF_ERR:RENAME_FAILED_DETAIL] " + e.getMessage(), e);
        }
    }

    private boolean isDirEmptyShizuku(IShizukuFileService svc, String dirPath) throws Exception {
        List<String> files = svc.listFiles(dirPath);
        if (files != null && !files.isEmpty()) return false;
        List<String> subDirs = svc.listSubDirs(dirPath);
        return subDirs == null || subDirs.isEmpty();
    }

    private boolean deleteDirRecursiveShizuku(IShizukuFileService svc, String dirPath) throws Exception {
        List<String> files = svc.listFiles(dirPath);
        if (files != null) {
            for (String row : files) {
                String[] parts = row.split("\\|", 3);
                if (parts.length == 3 && !parts[2].isEmpty()) {
                    if (!svc.deleteFile(dirPath + "/" + parts[2])) return false;
                }
            }
        }
        List<String> subDirs = svc.listSubDirs(dirPath);
        if (subDirs != null) {
            for (String sub : subDirs) {
                if (sub == null || sub.isEmpty()) continue;
                if (!deleteDirRecursiveShizuku(svc, dirPath + "/" + sub)) return false;
            }
        }
        return svc.deleteFile(dirPath);
    }

    private boolean mergeDirRecursiveShizuku(IShizukuFileService svc, String srcDir, String dstDir) throws Exception {
        List<String> files = svc.listFiles(srcDir);
        if (files != null) {
            for (String row : files) {
                String[] parts = row.split("\\|", 3);
                if (parts.length == 3 && !parts[2].isEmpty()) {
                    if (!svc.copyFile(srcDir + "/" + parts[2], dstDir + "/" + parts[2])) return false;
                }
            }
        }
        List<String> subDirs = svc.listSubDirs(srcDir);
        if (subDirs != null) {
            for (String sub : subDirs) {
                if (sub == null || sub.isEmpty()) continue;
                if (!mergeDirRecursiveShizuku(svc, srcDir + "/" + sub, dstDir + "/" + sub)) return false;
            }
        }
        return true;
    }

    private boolean copyDocumentFileContent(DocumentFile srcFile, DocumentFile dstDir, String name) throws Exception {
        String tmpName = ".tf_tmp_" + System.currentTimeMillis() + "_" + name;
        DocumentFile created = dstDir.createFile("application/octet-stream", tmpName);
        if (created == null) return false;
        ContentResolver resolver = getContext().getContentResolver();
        try (InputStream in = resolver.openInputStream(srcFile.getUri());
             OutputStream out = resolver.openOutputStream(created.getUri(), "wt")) {
            if (in == null || out == null) {
                created.delete();
                return false;
            }
            byte[] buf = new byte[32 * 1024];
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n > 0) out.write(buf, 0, n);
            }
            out.flush();
        } catch (Exception e) {
            created.delete();
            throw e;
        }
        DocumentFile existing = dstDir.findFile(name);
        if (existing != null && existing.isFile()) {
            if (!existing.delete()) {
                created.delete();
                return false;
            }
        }
        Uri renamed = DocumentsContract.renameDocument(resolver, created.getUri(), name);
        if (renamed == null && !created.renameTo(name)) {
            created.delete();
            return false;
        }
        return true;
    }

    private boolean mergeDocumentDirs(DocumentFile srcDir, DocumentFile dstDir) throws Exception {
        for (DocumentFile child : srcDir.listFiles()) {
            String name = child.getName();
            if (name == null || name.isEmpty()) continue;
            if (child.isDirectory()) {
                DocumentFile subDst = dstDir.findFile(name);
                if (subDst == null || !subDst.isDirectory()) {
                    subDst = dstDir.createDirectory(name);
                }
                if (subDst == null) return false;
                if (!mergeDocumentDirs(child, subDst)) return false;
            } else if (child.isFile()) {
                if (!copyDocumentFileContent(child, dstDir, name)) return false;
            }
        }
        return true;
    }

    @PluginMethod
    public void renameSubDir(PluginCall call) {
        String treeUriStr = call.getString("treeUri", "");
        String rawOldName = call.getString("oldName", "");
        String rawNewName = call.getString("newName", "");
        boolean checkOnly = call.getBoolean("checkOnly", false);
        String conflictMode = call.getString("conflictMode", "error");
        if (conflictMode == null || conflictMode.isEmpty()) conflictMode = "error";
        if (treeUriStr == null || treeUriStr.isEmpty()
            || rawOldName == null || rawOldName.trim().isEmpty()
            || rawNewName == null || rawNewName.trim().isEmpty()) {
            call.reject("[TF_ERR:MISSING_SUBDIR_RENAME_PARAMS]");
            return;
        }
        String oldSeg = sanitizeSingleSegment(rawOldName);
        String newSeg = sanitizeSingleSegment(rawNewName);
        if (oldSeg.isEmpty() || newSeg.isEmpty()) {
            call.reject("[TF_ERR:INVALID_SUBDIR_NAME]");
            return;
        }
        if (oldSeg.equals(newSeg)) {
            call.resolve(new JSObject().put("existed", false).put("renamed", false).put("conflict", false));
            return;
        }
        boolean caseOnly = oldSeg.equalsIgnoreCase(newSeg);

        try {
            if (isFsPath(treeUriStr)) {
                IShizukuFileService svc = requireShizukuService();
                String base = treeUriStr.replaceAll("/+$", "");
                String oldPath = base + "/" + oldSeg;
                String newPath = base + "/" + newSeg;
                boolean existed = svc.isDirectory(oldPath);
                if (!existed) {
                    call.resolve(new JSObject().put("existed", false).put("renamed", false).put("conflict", false));
                    return;
                }
                boolean conflict = false;
                if (caseOnly) {
                    List<String> subDirs = svc.listSubDirs(base);
                    if (subDirs != null && subDirs.contains(newSeg)) {
                        conflict = true;
                    }
                    if (!conflict) {
                        List<String> files = svc.listFiles(base);
                        if (files != null) {
                            for (String row : files) {
                                String[] parts = row.split("\\|", 3);
                                if (parts.length == 3 && parts[2].equals(newSeg)) {
                                    conflict = true;
                                    break;
                                }
                            }
                        }
                    }
                } else {
                    conflict = svc.exists(newPath);
                }
                boolean conflictIsDir = conflict && svc.isDirectory(newPath);
                boolean conflictIsEmpty = conflictIsDir && isDirEmptyShizuku(svc, newPath);
                if (checkOnly) {
                    call.resolve(new JSObject()
                        .put("existed", true)
                        .put("renamed", false)
                        .put("conflict", conflict)
                        .put("conflictIsDir", conflictIsDir)
                        .put("conflictIsEmpty", conflictIsEmpty));
                    return;
                }
                if (conflict) {
                    if (!conflictIsDir) {
                        call.reject("[TF_ERR:MAP_DIR_EXISTS|" + newSeg + "]");
                        return;
                    }
                    if (conflictIsEmpty || "replace".equals(conflictMode)) {
                        String stagedPath = base + "/." + newSeg + ".tf_replace_" + System.currentTimeMillis();
                        if (!svc.renameTo(newPath, stagedPath)) {
                            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                            return;
                        }
                        if (!svc.renameTo(oldPath, newPath)) {
                            svc.renameTo(stagedPath, newPath);
                            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                            return;
                        }
                        try {
                            deleteDirRecursiveShizuku(svc, stagedPath);
                        } catch (Exception ignored) {
                        }
                        call.resolve(new JSObject().put("existed", true).put("renamed", true).put("conflict", false));
                        return;
                    }
                    if ("merge".equals(conflictMode)) {
                        if (!mergeDirRecursiveShizuku(svc, oldPath, newPath)) {
                            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                            return;
                        }
                        deleteDirRecursiveShizuku(svc, oldPath);
                        call.resolve(new JSObject().put("existed", true).put("renamed", true).put("conflict", false));
                        return;
                    }
                    call.reject("[TF_ERR:MAP_DIR_EXISTS|" + newSeg + "]");
                    return;
                }
                if (!svc.renameTo(oldPath, newPath)) {
                    call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                    return;
                }
                call.resolve(new JSObject().put("existed", true).put("renamed", true).put("conflict", false));
                return;
            }

            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(treeUriStr));
            if (tree == null || !tree.exists() || !tree.canWrite()) {
                call.reject("[TF_ERR:DIR_NO_WRITE_PERMISSION]");
                return;
            }
            DocumentFile[] children = tree.listFiles();
            DocumentFile oldDir = null;
            for (DocumentFile child : children) {
                String childName = child.getName();
                if (childName == null) continue;
                if (child.isDirectory() && childName.equalsIgnoreCase(oldSeg)) {
                    if (oldDir == null || childName.equals(oldSeg)) {
                        oldDir = child;
                    }
                }
            }
            if (oldDir == null) {
                call.resolve(new JSObject().put("existed", false).put("renamed", false).put("conflict", false));
                return;
            }
            if (newSeg.equals(oldDir.getName())) {
                call.resolve(new JSObject().put("existed", true).put("renamed", !checkOnly).put("conflict", false));
                return;
            }
            DocumentFile conflictTarget = null;
            for (DocumentFile child : children) {
                if (child == oldDir) continue;
                String childName = child.getName();
                if (childName == null) continue;
                if (childName.equals(newSeg) || (!caseOnly && childName.equalsIgnoreCase(newSeg))) {
                    conflictTarget = child;
                    break;
                }
            }
            boolean conflict = conflictTarget != null;
            boolean conflictIsDir = conflict && conflictTarget.isDirectory();
            boolean conflictIsEmpty = conflictIsDir && conflictTarget.listFiles().length == 0;
            if (checkOnly) {
                call.resolve(new JSObject()
                    .put("existed", true)
                    .put("renamed", false)
                    .put("conflict", conflict)
                    .put("conflictIsDir", conflictIsDir)
                    .put("conflictIsEmpty", conflictIsEmpty));
                return;
            }
            Uri stagedTargetUri = null;
            if (conflict) {
                if (!conflictIsDir) {
                    call.reject("[TF_ERR:MAP_DIR_EXISTS|" + newSeg + "]");
                    return;
                }
                if (conflictIsEmpty || "replace".equals(conflictMode)) {
                    String stagedName = "." + newSeg + ".tf_replace_" + System.currentTimeMillis();
                    stagedTargetUri = DocumentsContract.renameDocument(
                        getContext().getContentResolver(),
                        conflictTarget.getUri(),
                        stagedName
                    );
                    if (stagedTargetUri == null) {
                        if (!conflictTarget.renameTo(stagedName)) {
                            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                            return;
                        }
                        DocumentFile stagedDoc = tree.findFile(stagedName);
                        stagedTargetUri = stagedDoc != null ? stagedDoc.getUri() : conflictTarget.getUri();
                    }
                } else if ("merge".equals(conflictMode)) {
                    if (!mergeDocumentDirs(oldDir, conflictTarget)) {
                        call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                        return;
                    }
                    oldDir.delete();
                    call.resolve(new JSObject().put("existed", true).put("renamed", true).put("conflict", false));
                    return;
                } else {
                    call.reject("[TF_ERR:MAP_DIR_EXISTS|" + newSeg + "]");
                    return;
                }
            }
            Uri renamed = DocumentsContract.renameDocument(getContext().getContentResolver(), oldDir.getUri(), newSeg);
            if (renamed == null && caseOnly) {
                String tmpName = "." + oldSeg + ".tf_case_" + System.currentTimeMillis();
                Uri tmpUri = DocumentsContract.renameDocument(getContext().getContentResolver(), oldDir.getUri(), tmpName);
                if (tmpUri != null) {
                    renamed = DocumentsContract.renameDocument(getContext().getContentResolver(), tmpUri, newSeg);
                    if (renamed == null) {
                        Uri restored = DocumentsContract.renameDocument(getContext().getContentResolver(), tmpUri, oldSeg);
                        if (stagedTargetUri != null) {
                            DocumentsContract.renameDocument(getContext().getContentResolver(), stagedTargetUri, newSeg);
                        }
                        if (restored == null) {
                            call.reject("[TF_ERR:MAP_DIR_RENAME_TMP_LEFT|" + tmpName + "|" + oldSeg + "]");
                        } else {
                            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                        }
                        return;
                    }
                }
            }
            if (renamed == null && !oldDir.renameTo(newSeg)) {
                if (stagedTargetUri != null) {
                    DocumentsContract.renameDocument(getContext().getContentResolver(), stagedTargetUri, newSeg);
                }
                call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED]");
                return;
            }
            if (stagedTargetUri != null) {
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), stagedTargetUri);
                } catch (Exception ignored) {
                }
            }
            call.resolve(new JSObject().put("existed", true).put("renamed", true).put("conflict", false));
        } catch (Exception e) {
            call.reject("[TF_ERR:MAP_DIR_RENAME_FAILED_DETAIL] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deleteUri(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("[TF_ERR:MISSING_FILE_URI]");
            return;
        }
        try {
            if (isFsPath(uriStr)) {
                if (!requireShizukuService().deleteFile(uriStr)) {
                    call.reject("[TF_ERR:DELETE_FILE_FAILED]");
                    return;
                }
                call.resolve(new JSObject().put("deleted", true));
                return;
            }
            Uri uri = Uri.parse(uriStr);
            boolean deleted = DocumentsContract.deleteDocument(getContext().getContentResolver(), uri);
            if (!deleted) {
                DocumentFile df = DocumentFile.fromSingleUri(getContext(), uri);
                deleted = df != null && df.delete();
            }
            if (!deleted) {
                call.reject("[TF_ERR:DELETE_FILE_FAILED]");
                return;
            }
            call.resolve(new JSObject().put("deleted", true));
        } catch (Exception e) {
            call.reject("[TF_ERR:DELETE_FILE_FAILED_DETAIL] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void pickSaveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "onFilePicked");
    }

    @ActivityCallback
    private void onFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        tryPersistPermission(uri, result.getData().getFlags());
        try {
            byte[] data = readUriBytes(uri, 0);
            String name = queryDisplayName(uri);
            long modifiedMs = 0L;
            DocumentFile df = DocumentFile.fromSingleUri(getContext(), uri);
            if (df != null) modifiedMs = Math.max(0L, df.lastModified());
            JSObject out = new JSObject();
            out.put("cancelled", false);
            out.put("uri", uri.toString());
            out.put("name", name != null ? name : "save.bin");
            out.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            out.put("modifiedMs", modifiedMs);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("[TF_ERR:READ_PICKED_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void saveBytesAs(PluginCall call) {
        String defaultName = call.getString("defaultName", "save.bin");
        String b64 = call.getString("base64");
        if (b64 == null) {
            call.reject("[TF_ERR:MISSING_EXPORT_CONTENT]");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, defaultName);
        startActivityForResult(call, intent, "onSaveAsPicked");
    }

    @ActivityCallback
    private void onSaveAsPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri uri = result.getData().getData();
        String b64 = call.getString("base64");
        if (uri == null || b64 == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        tryPersistPermission(uri, result.getData().getFlags());
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            writeUriBytes(uri, bytes);
            String name = queryDisplayName(uri);
            call.resolve(
                new JSObject()
                    .put("cancelled", false)
                    .put("uri", uri.toString())
                    .put("name", name != null ? name : call.getString("defaultName", "save.bin"))
            );
        } catch (Exception e) {
            call.reject("[TF_ERR:EXPORT_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("[TF_ERR:MISSING_CLIPBOARD_CONTENT]");
            return;
        }
        String label = call.getString("label", "TerraFlora");
        mainHandler.post(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) {
                    call.reject("[TF_ERR:CLIPBOARD_UNAVAILABLE]");
                    return;
                }
                cm.setPrimaryClip(ClipData.newPlainText(label != null && !label.isEmpty() ? label : "TerraFlora", text));
                call.resolve(new JSObject().put("copied", true));
            } catch (Exception e) {
                call.reject("[TF_ERR:CLIPBOARD_WRITE_FAILED] " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("[TF_ERR:MISSING_SHARE_CONTENT]");
            return;
        }
        String title = call.getString("title", "TerraFlora");
        String safeTitle = title != null && !title.isEmpty() ? title : "TerraFlora";
        mainHandler.post(() -> {
            try {
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                sendIntent.putExtra(Intent.EXTRA_TEXT, text);
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                Intent chooser = Intent.createChooser(sendIntent, safeTitle);
                Activity activity = getActivity();
                if (activity != null) {
                    activity.startActivity(chooser);
                } else {
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(chooser);
                }
                call.resolve(new JSObject().put("shared", true));
            } catch (Exception e) {
                call.reject("[TF_ERR:SHARE_LAUNCH_FAILED] " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("[TF_ERR:MISSING_SHARE_PATH]");
            return;
        }
        String rawFileName = call.getString("fileName");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String safeMime = (mimeType != null && !mimeType.trim().isEmpty())
            ? mimeType.trim()
            : "application/octet-stream";
        String title = call.getString("title");

        Thread worker = new Thread(() -> {
            File slotDir = null;
            try {
                Context ctx = getContext();
                String inferredName = rawFileName;
                if (inferredName == null || inferredName.trim().isEmpty()) {
                    if (isFsPath(uriStr)) {
                        int slash = uriStr.lastIndexOf('/');
                        inferredName = slash >= 0 ? uriStr.substring(slash + 1) : uriStr;
                    } else {
                        inferredName = queryDisplayNameFromResolver(ctx.getContentResolver(), Uri.parse(uriStr));
                    }
                }
                String safeFileName = sanitizeExportFileName(inferredName);
                String safeTitle = (title != null && !title.trim().isEmpty())
                    ? title.trim()
                    : ("分享 " + safeFileName);

                File shareRoot = new File(ctx.getCacheDir(), SHARE_SUBDIR);
                slotDir = new File(shareRoot, UUID.randomUUID().toString().replace("-", "").substring(0, 12));
                if (!slotDir.exists() && !slotDir.mkdirs()) {
                    throw new IllegalStateException("[TF_ERR:SHARE_CACHE_DIR_FAILED]");
                }
                File tempFile = new File(slotDir, safeFileName);
                streamSourceToLocalFile(uriStr, tempFile);

                Uri shareUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", tempFile);
                File finalSlotDir = slotDir;
                mainHandler.post(() -> {
                    try {
                        Intent sendIntent = new Intent(Intent.ACTION_SEND);
                        sendIntent.setType(safeMime);
                        sendIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeFileName);
                        sendIntent.setClipData(ClipData.newRawUri(safeFileName, shareUri));
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        Intent chooser = Intent.createChooser(sendIntent, safeTitle);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        Activity activity = getActivity();
                        if (activity != null) {
                            activity.startActivity(chooser);
                        } else {
                            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            ctx.startActivity(chooser);
                        }
                        call.resolve(new JSObject().put("shared", true));
                    } catch (Exception e) {
                        deleteDirQuietly(finalSlotDir);
                        call.reject("[TF_ERR:SHARE_LAUNCH_FAILED] " + e.getMessage(), e);
                    }
                });
            } catch (Exception e) {
                deleteDirQuietly(slotDir);
                call.reject("[TF_ERR:SHARE_PREPARE_FAILED] " + e.getMessage(), e);
            }
        }, "terraflora-share-file");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void openFolderExternal(PluginCall call) {
        String rawPath = call.getString("path", "");
        String chooserTitle = call.getString("chooserTitle", "");
        if (rawPath == null || rawPath.trim().isEmpty()) {
            call.reject("[TF_ERR:DIR_NOT_ACCESSIBLE]");
            return;
        }
        String fsPath = rawPath.trim().replaceAll("/+$", "");
        String relPath = fsPath;
        if (relPath.startsWith("/storage/emulated/0/")) {
            relPath = relPath.substring("/storage/emulated/0/".length());
        } else if (relPath.equals("/storage/emulated/0")) {
            relPath = "";
        } else if (relPath.startsWith("/")) {
            relPath = relPath.substring(1);
        }

        // 若目录内存在具体文件或子目录（如 global-metadata.dat / Players），优先定位到其中首个条目，
        // 这样调用系统「打开方式」并选 MT 管理器「定位所在位置」时会直接进入该目录并高亮对应条目。
        String targetRel = relPath;
        if (isShizukuRunning() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
            try {
                IShizukuFileService svc = requireShizukuService();
                String anchorName = null;
                List<String> files = svc.listFiles(fsPath);
                if (files != null) {
                    for (String row : files) {
                        if (row == null) continue;
                        String[] parts = row.split("\\|", 3);
                        if (parts.length == 3 && !parts[2].isEmpty() && !parts[2].endsWith(TMP_SUFFIX)) {
                            anchorName = parts[2];
                            break;
                        }
                    }
                }
                if (anchorName == null) {
                    List<String> subDirs = svc.listSubDirs(fsPath);
                    if (subDirs != null && !subDirs.isEmpty()) {
                        anchorName = subDirs.get(0);
                    }
                }
                if (anchorName != null && !anchorName.isEmpty()) {
                    targetRel = relPath.isEmpty() ? anchorName : (relPath + "/" + anchorName);
                }
            } catch (Exception ignored) {
                // 回退到定位目录自身
            }
        }

        final String finalTargetRel = targetRel;
        final String finalTargetFsPath = targetRel.isEmpty()
            ? "/storage/emulated/0"
            : ("/storage/emulated/0/" + targetRel);
        final String finalTitle = (chooserTitle != null && !chooserTitle.trim().isEmpty())
            ? chooserTitle.trim()
            : "Open With";

        mainHandler.post(() -> {
            Context ctx = getContext();
            Activity activity = getActivity();
            Uri targetUri = DocumentsContract.buildDocumentUri(
                "com.android.externalstorage.documents",
                "primary:" + finalTargetRel
            );

            // 注意：绝不能对手工构造的 com.android.externalstorage.documents URI 加 FLAG_GRANT_READ_URI_PERMISSION，
            // 否则 Android AMS 会直接抛出 SecurityException（应用未持有该 SAF URI 授权）。
            // 去掉 grant flag 后系统会正常弹出「打开方式」面板，由 MT 管理器「定位所在位置」等解析 primary: 路径。
            try {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(targetUri, "application/octet-stream");
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                Intent chooser = Intent.createChooser(viewIntent, finalTitle);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    chooser.putExtra(
                        Intent.EXTRA_EXCLUDE_COMPONENTS,
                        new ComponentName[] { new ComponentName(ctx, MainActivity.class) }
                    );
                }
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (activity != null) {
                    activity.startActivity(chooser);
                } else {
                    ctx.startActivity(chooser);
                }
                call.resolve(new JSObject().put("opened", true).put("method", "chooser"));
                return;
            } catch (Exception ignored) {
                // 回退使用自有 FileProvider URI（可合法授权）
            }

            try {
                Uri fpUri = FileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".fileprovider",
                    new File(finalTargetFsPath)
                );
                Intent fpIntent = new Intent(Intent.ACTION_VIEW);
                fpIntent.setDataAndType(fpUri, "application/octet-stream");
                fpIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                Intent chooser = Intent.createChooser(fpIntent, finalTitle);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    chooser.putExtra(
                        Intent.EXTRA_EXCLUDE_COMPONENTS,
                        new ComponentName[] { new ComponentName(ctx, MainActivity.class) }
                    );
                }
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (activity != null) {
                    activity.startActivity(chooser);
                } else {
                    ctx.startActivity(chooser);
                }
                call.resolve(new JSObject().put("opened", true).put("method", "chooser"));
            } catch (Exception e) {
                call.resolve(new JSObject().put("opened", false).put("method", "none"));
            }
        });
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        mainHandler.post(() -> {
            Activity activity = getActivity();
            if (activity != null) {
                activity.finish();
            }
            call.resolve();
        });
    }

    public static void stageIncomingUri(Context context, Uri uri, Bridge bridge) {
        if (context == null || uri == null) return;
        final Context appCtx = context.getApplicationContext();
        final String rawName = queryDisplayNameFromResolver(appCtx.getContentResolver(), uri);
        final String safeName = sanitizeIncomingFileName(rawName);
        final String initialKind = inferIncomingKind(safeName);
        final File incomingDir = new File(appCtx.getCacheDir(), INCOMING_SUBDIR);
        if (!incomingDir.exists()) {
            incomingDir.mkdirs();
        }
        cleanupOldIncomingFiles(incomingDir);

        final String id = UUID.randomUUID().toString();
        final File tempFile = new File(incomingDir, id + ".bin");
        final IncomingStage stage = new IncomingStage(id, safeName, initialKind, tempFile);

        InputStream openedStream;
        try {
            openedStream = appCtx.getContentResolver().openInputStream(uri);
        } catch (Exception e) {
            openedStream = null;
            stage.error = "[TF_ERR:IMPORT_READ_SHARED_FAILED] " + e.getMessage();
        }
        if (openedStream == null && stage.error == null) {
            stage.error = "[TF_ERR:IMPORT_STREAM_EXPIRED]";
        }

        IncomingStage previousPending;
        synchronized (INCOMING_LOCK) {
            previousPending = activeIncoming;
            activeIncoming = stage;
        }
        if (previousPending != null) {
            deleteFileQuietly(previousPending.tempFile);
        }

        if (stage.error != null) {
            stage.doneLatch.countDown();
            dispatchIncomingEvent(bridge);
            return;
        }

        final InputStream inputStream = openedStream;
        Thread worker = new Thread(() -> {
            try (InputStream in = inputStream;
                 FileOutputStream out = new FileOutputStream(tempFile);
                 ByteArrayOutputStream headOut = new ByteArrayOutputStream()) {
                byte[] buf = new byte[IO_BUFFER_SIZE];
                long total = 0L;
                int n;
                while ((n = in.read(buf)) >= 0) {
                    if (n == 0) continue;
                    out.write(buf, 0, n);
                    total += n;
                    int headRem = INCOMING_HEAD_BYTES - headOut.size();
                    if (headRem > 0) {
                        headOut.write(buf, 0, Math.min(n, headRem));
                    }
                }
                out.flush();
                byte[] headBytes = headOut.toByteArray();
                stage.size = total;
                stage.kind = detectIncomingKind(stage.kind, headBytes);
                stage.headBase64 = Base64.encodeToString(headBytes, Base64.NO_WRAP);
            } catch (Exception e) {
                stage.error = "[TF_ERR:IMPORT_STAGE_FAILED] " + e.getMessage();
                deleteFileQuietly(tempFile);
            } finally {
                stage.doneLatch.countDown();
                dispatchIncomingEvent(bridge);
            }
        }, "terraflora-stage-incoming");
        worker.setDaemon(true);
        worker.start();
    }

    private static void dispatchIncomingEvent(Bridge bridge) {
        if (bridge == null) return;
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                bridge.eval("window.dispatchEvent(new CustomEvent('terraflora-incoming-save'));", null);
            } catch (Exception ignored) {
                // WebView 尚未就绪时由前端挂载后主动 consumePendingIncoming 兜底
            }
        });
    }

    @PluginMethod
    public void consumePendingIncoming(PluginCall call) {
        Thread worker = new Thread(() -> {
            IncomingStage stage;
            synchronized (INCOMING_LOCK) {
                stage = activeIncoming;
                activeIncoming = null;
            }
            if (stage == null) {
                call.resolve(new JSObject().put("hasPending", false));
                return;
            }
            try {
                stage.doneLatch.await(30, TimeUnit.SECONDS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            if (stage.error != null || !stage.tempFile.exists()) {
                deleteFileQuietly(stage.tempFile);
                JSObject out = new JSObject().put("hasPending", false);
                if (stage.error != null) out.put("error", stage.error);
                call.resolve(out);
                return;
            }
            stagedIncomingMap.put(stage.id, stage);
            JSObject out = new JSObject();
            out.put("hasPending", true);
            out.put("id", stage.id);
            out.put("fileName", stage.fileName);
            out.put("kind", stage.kind);
            out.put("size", stage.size);
            out.put("headBase64", stage.headBase64);
            call.resolve(out);
        }, "terraflora-consume-incoming");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void readIncomingBytes(PluginCall call) {
        String id = call.getString("id");
        IncomingStage stage = id != null ? stagedIncomingMap.get(id) : null;
        if (stage == null || !stage.tempFile.exists()) {
            call.reject("[TF_ERR:IMPORT_TMP_EXPIRED]");
            return;
        }
        Thread worker = new Thread(() -> {
            try (InputStream in = new FileInputStream(stage.tempFile);
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[IO_BUFFER_SIZE];
                int n;
                while ((n = in.read(buf)) >= 0) {
                    if (n > 0) out.write(buf, 0, n);
                }
                call.resolve(new JSObject().put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)));
            } catch (Exception e) {
                call.reject("[TF_ERR:IMPORT_READ_TMP_FAILED] " + e.getMessage(), e);
            }
        }, "terraflora-read-incoming");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void discardIncoming(PluginCall call) {
        String id = call.getString("id");
        if (id != null) {
            IncomingStage stage = stagedIncomingMap.remove(id);
            if (stage != null) {
                deleteFileQuietly(stage.tempFile);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void importIncomingToDir(PluginCall call) {
        String id = call.getString("id");
        String treeUriStr = call.getString("treeUri");
        String rawFileName = call.getString("fileName");
        String conflictMode = call.getString("conflictMode", "auto-rename");
        boolean backup = Boolean.TRUE.equals(call.getBoolean("backup", true));
        String patchMagic = call.getString("patchMagic");
        Integer magicOffsetObj = call.getInt("magicOffset");
        String base64Override = call.getString("base64Override");

        if (id == null || id.isEmpty() || treeUriStr == null || treeUriStr.isEmpty() || rawFileName == null || rawFileName.isEmpty()) {
            call.reject("[TF_ERR:IMPORT_MISSING_PARAMS]");
            return;
        }
        IncomingStage stage = stagedIncomingMap.get(id);
        if ((base64Override == null || base64Override.isEmpty()) && (stage == null || !stage.tempFile.exists())) {
            call.reject("[TF_ERR:IMPORT_TMP_EXPIRED]");
            return;
        }

        final String baseName = sanitizeIncomingFileName(rawFileName);
        final byte[] magicBytes;
        final int magicOffset = magicOffsetObj != null ? magicOffsetObj : -1;
        if ("relogic".equals(patchMagic) || "xindong".equals(patchMagic)) {
            magicBytes = patchMagic.getBytes(StandardCharsets.US_ASCII);
        } else {
            magicBytes = null;
        }

        Thread worker = new Thread(() -> {
            try {
                byte[] overrideBytes = (base64Override != null && !base64Override.isEmpty())
                    ? Base64.decode(base64Override, Base64.DEFAULT)
                    : null;

                if (isFsPath(treeUriStr)) {
                    IShizukuFileService svc = requireShizukuService();
                    String baseDir = treeUriStr.replaceAll("/+$", "");
                    String resolvedName = resolveUniqueFsName(svc, baseDir, baseName, conflictMode);
                    String targetPath = baseDir + "/" + resolvedName;
                    String backupPath;
                    if (overrideBytes != null) {
                        backupPath = writeShizukuAtomic(svc, targetPath, overrideBytes, backup);
                    } else {
                        backupPath = streamFileToShizukuAtomic(svc, stage.tempFile, targetPath, backup, magicBytes, magicOffset);
                    }
                    JSObject out = new JSObject().put("path", targetPath).put("name", resolvedName);
                    if (backupPath != null) out.put("backupPath", backupPath);
                    call.resolve(out);
                    return;
                }

                DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(treeUriStr));
                if (tree == null || !tree.exists() || !tree.canWrite()) {
                    call.reject("[TF_ERR:DIR_NO_WRITE_PERMISSION]");
                    return;
                }
                String resolvedName = resolveUniqueSafName(tree, baseName, conflictMode);
                DocumentFile existing = tree.findFile(resolvedName);
                String backupPath = null;
                if (existing != null && existing.exists() && "overwrite".equals(conflictMode) && backup) {
                    String backupName = autoBackupPathForFs(resolvedName);
                    if (backupName != null) {
                        DocumentFile backupDoc = tree.findFile(backupName);
                        if (backupDoc == null || !backupDoc.exists()) {
                            backupDoc = tree.createFile("application/octet-stream", backupName);
                        }
                        if (backupDoc != null) {
                            copyUriToUri(existing.getUri(), backupDoc.getUri());
                            backupPath = backupDoc.getUri().toString();
                        }
                    }
                }
                DocumentFile target = (existing != null && existing.exists())
                    ? existing
                    : tree.createFile("application/octet-stream", resolvedName);
                if (target == null) {
                    call.reject("[TF_ERR:CREATE_FILE_FAILED|" + resolvedName + "]");
                    return;
                }
                if (overrideBytes != null) {
                    writeUriBytes(target.getUri(), overrideBytes);
                } else {
                    streamFileToUri(stage.tempFile, target.getUri(), magicBytes, magicOffset);
                }
                JSObject out = new JSObject()
                    .put("path", target.getUri().toString())
                    .put("name", target.getName() != null ? target.getName() : resolvedName);
                if (backupPath != null) out.put("backupPath", backupPath);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("[TF_ERR:IMPORT_FAILED] " + e.getMessage(), e);
            }
        }, "terraflora-import-incoming");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void copySaveToDir(PluginCall call) {
        String sourceUriStr = call.getString("sourceUri");
        String treeUriStr = call.getString("treeUri");
        String rawFileName = call.getString("fileName");
        String conflictMode = call.getString("conflictMode", "auto-rename");
        boolean backup = Boolean.TRUE.equals(call.getBoolean("backup", true));
        String patchMagic = call.getString("patchMagic");
        Integer magicOffsetObj = call.getInt("magicOffset");
        String base64Override = call.getString("base64Override");

        if (treeUriStr == null || treeUriStr.isEmpty() || rawFileName == null || rawFileName.isEmpty()) {
            call.reject("[TF_ERR:COPY_MISSING_TARGET]");
            return;
        }
        boolean hasOverride = base64Override != null && !base64Override.isEmpty();
        if (!hasOverride && (sourceUriStr == null || sourceUriStr.isEmpty())) {
            call.reject("[TF_ERR:COPY_MISSING_SOURCE]");
            return;
        }
        if (isFsPath(treeUriStr) && !isSafeFsPath(treeUriStr)) {
            call.reject("[TF_ERR:COPY_INVALID_TARGET_DIR]");
            return;
        }
        if (!hasOverride && isFsPath(sourceUriStr) && !isSafeFsPath(sourceUriStr)) {
            call.reject("[TF_ERR:COPY_INVALID_SOURCE_PATH]");
            return;
        }

        final String baseName = sanitizeIncomingFileName(rawFileName);
        final byte[] magicBytes;
        final int magicOffset = magicOffsetObj != null ? magicOffsetObj : -1;
        if ("relogic".equals(patchMagic) || "xindong".equals(patchMagic)) {
            magicBytes = patchMagic.getBytes(StandardCharsets.US_ASCII);
        } else {
            magicBytes = null;
        }

        Thread worker = new Thread(() -> {
            File stagedTemp = null;
            try {
                byte[] overrideBytes = hasOverride
                    ? Base64.decode(base64Override, Base64.DEFAULT)
                    : null;

                // 预先把源文件流式暂存到本地缓存（SAF 写入或需要改签名时，避免在读取失败前损坏目标）
                boolean needsLocalStage = overrideBytes == null
                    && (!isFsPath(treeUriStr) || !isFsPath(sourceUriStr) || magicBytes != null);
                if (needsLocalStage) {
                    File copyTmpDir = new File(getContext().getCacheDir(), "copy_tmp");
                    copyTmpDir.mkdirs();
                    stagedTemp = new File(copyTmpDir, UUID.randomUUID().toString().replace("-", "") + ".tmp");
                    streamSourceToLocalFile(sourceUriStr, stagedTemp);
                }

                synchronized (COPY_LOCK) {
                    if (isFsPath(treeUriStr)) {
                        IShizukuFileService svc = requireShizukuService();
                        String baseDir = normalizeFsDir(treeUriStr);
                        String resolvedName = resolveUniqueFsName(svc, baseDir, baseName, conflictMode);
                        String targetPath = baseDir + "/" + resolvedName;
                        String backupPath;
                        if (overrideBytes != null) {
                            backupPath = writeShizukuAtomic(svc, targetPath, overrideBytes, backup);
                        } else if (stagedTemp == null) {
                            backupPath = copyShizukuAtomic(svc, sourceUriStr, targetPath, backup);
                        } else {
                            backupPath = streamFileToShizukuAtomic(svc, stagedTemp, targetPath, backup, magicBytes, magicOffset);
                        }
                        JSObject out = new JSObject().put("path", targetPath).put("name", resolvedName);
                        if (backupPath != null) out.put("backupPath", backupPath);
                        call.resolve(out);
                        return;
                    }

                    DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(treeUriStr));
                    if (tree == null || !tree.exists() || !tree.canWrite()) {
                        call.reject("[TF_ERR:DIR_NO_WRITE_PERMISSION]");
                        return;
                    }
                    String resolvedName = resolveUniqueSafName(tree, baseName, conflictMode);
                    DocumentFile existing = tree.findFile(resolvedName);
                    DocumentFile backupDoc = null;
                    String backupPath = null;
                    if (existing != null && existing.exists() && "overwrite".equals(conflictMode) && backup) {
                        String backupName = autoBackupFileName(resolvedName);
                        backupDoc = tree.findFile(backupName);
                        if (backupDoc == null || !backupDoc.exists()) {
                            backupDoc = tree.createFile("application/octet-stream", backupName);
                        }
                        if (backupDoc == null) {
                            call.reject("[TF_ERR:COPY_BACKUP_FAILED]");
                            return;
                        }
                        copyUriToUri(existing.getUri(), backupDoc.getUri());
                        backupPath = backupDoc.getUri().toString();
                    }

                    boolean createdNewTarget = false;
                    DocumentFile target;
                    if (existing != null && existing.exists()) {
                        target = existing;
                    } else {
                        target = tree.createFile("application/octet-stream", resolvedName);
                        createdNewTarget = target != null;
                    }
                    if (target == null) {
                        call.reject("[TF_ERR:CREATE_FILE_FAILED|" + resolvedName + "]");
                        return;
                    }

                    try {
                        if (overrideBytes != null) {
                            writeUriBytes(target.getUri(), overrideBytes);
                        } else {
                            streamFileToUri(stagedTemp, target.getUri(), magicBytes, magicOffset);
                        }
                    } catch (Exception writeErr) {
                        if (createdNewTarget) {
                            try {
                                target.delete();
                            } catch (Exception ignored) {
                            }
                        } else if (backupDoc != null) {
                            try {
                                copyUriToUri(backupDoc.getUri(), target.getUri());
                            } catch (Exception ignored) {
                            }
                        }
                        throw writeErr;
                    }

                    JSObject out = new JSObject()
                        .put("path", target.getUri().toString())
                        .put("name", target.getName() != null ? target.getName() : resolvedName);
                    if (backupPath != null) out.put("backupPath", backupPath);
                    call.resolve(out);
                }
            } catch (OutOfMemoryError oom) {
                call.reject("[TF_ERR:COPY_OOM]", new RuntimeException(oom));
            } catch (Exception e) {
                call.reject("[TF_ERR:COPY_FAILED] " + e.getMessage(), e);
            } finally {
                deleteFileQuietly(stagedTemp);
            }
        }, "terraflora-copy-save");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void saveExportFile(PluginCall call) {
        String rawName = call.getString("fileName", "export.bin");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String category = call.getString("category", "json");
        String b64 = call.getString("base64");
        if (b64 == null) {
            call.reject("[TF_ERR:MISSING_EXPORT_CONTENT]");
            return;
        }

        String safeName = sanitizeExportFileName(rawName);
        boolean isImage = "image".equals(category);
        String safeMime = (mimeType != null && !mimeType.isEmpty())
            ? mimeType
            : (isImage ? "image/png" : "application/octet-stream");

        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = isImage
                    ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                String relDir = (isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/TerraFlora";

                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relDir);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri itemUri = resolver.insert(collection, values);
                if (itemUri == null) {
                    call.reject("[TF_ERR:CREATE_EXPORT_FILE_FAILED]");
                    return;
                }
                try {
                    try (OutputStream out = resolver.openOutputStream(itemUri, "w")) {
                        if (out == null) throw new IllegalStateException("[TF_ERR:STREAM_OPEN_WRITE_FAILED]");
                        out.write(bytes);
                        out.flush();
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(itemUri, done, null, null);

                    String finalName = queryDisplayName(itemUri);
                    String shownName = (finalName != null && !finalName.isEmpty()) ? finalName : safeName;
                    String location = (isImage ? "相册 Pictures/TerraFlora/" : "Download/TerraFlora/") + shownName;
                    call.resolve(new JSObject().put("saved", true).put("location", location));
                } catch (Exception writeErr) {
                    try {
                        resolver.delete(itemUri, null, null);
                    } catch (Exception ignored) {
                    }
                    throw writeErr;
                }
                return;
            }

            File baseDir = getContext().getExternalFilesDir(isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS);
            if (baseDir == null) {
                baseDir = getContext().getFilesDir();
            }
            File targetDir = new File(baseDir, "TerraFlora");
            if (!targetDir.exists() && !targetDir.mkdirs()) {
                throw new IllegalStateException("[TF_ERR:CREATE_EXPORT_DIR_FAILED]");
            }
            File dest = nextAvailableFile(targetDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(dest)) {
                fos.write(bytes);
                fos.flush();
            }
            call.resolve(new JSObject().put("saved", true).put("location", dest.getAbsolutePath()));
        } catch (Exception e) {
            call.reject("[TF_ERR:SAVE_EXPORT_FILE_FAILED] " + e.getMessage(), e);
        }
    }

    private static String sanitizeExportFileName(String rawName) {
        String name = rawName == null ? "" : rawName.trim();
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) name = name.substring(slash + 1);
        while (name.startsWith(".")) name = name.substring(1);
        name = name.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_").trim();
        return name.isEmpty() ? "export.bin" : name;
    }

    private static File nextAvailableFile(File dir, String fileName) {
        File candidate = new File(dir, fileName);
        if (!candidate.exists()) return candidate;
        int dot = fileName.lastIndexOf('.');
        String stem = dot > 0 ? fileName.substring(0, dot) : fileName;
        String ext = dot > 0 ? fileName.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            File alt = new File(dir, stem + " (" + i + ")" + ext);
            if (!alt.exists()) return alt;
        }
        return new File(dir, stem + "_" + System.currentTimeMillis() + ext);
    }

    private byte[] readShizukuBytes(IShizukuFileService svc, String path, int maxBytes) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        long offset = 0L;
        while (true) {
            int toRead = SHIZUKU_CHUNK_SIZE;
            if (maxBytes > 0) {
                int remaining = (int) (maxBytes - offset);
                if (remaining <= 0) break;
                toRead = Math.min(toRead, remaining);
            }
            byte[] chunk = svc.readChunk(path, offset, toRead);
            if (chunk == null) {
                throw new IllegalStateException("[TF_ERR:READ_PATH_FAILED|" + path + "]");
            }
            if (chunk.length == 0) break;
            out.write(chunk);
            offset += chunk.length;
            if (chunk.length < toRead) break;
        }
        return out.toByteArray();
    }

    private String writeShizukuAtomic(
        IShizukuFileService svc,
        String targetPath,
        byte[] bytes,
        boolean shouldBackup
    ) throws Exception {
        String tmpPath = targetPath + TMP_SUFFIX;
        String backupPath = null;
        try {
            svc.deleteFile(tmpPath);
            if (bytes.length == 0) {
                if (!svc.writeStart(tmpPath, new byte[0])) {
                    throw new IllegalStateException("[TF_ERR:TMP_CREATE_FAILED]");
                }
            } else {
                for (int offset = 0; offset < bytes.length; offset += SHIZUKU_CHUNK_SIZE) {
                    int len = Math.min(SHIZUKU_CHUNK_SIZE, bytes.length - offset);
                    byte[] slice = new byte[len];
                    System.arraycopy(bytes, offset, slice, 0, len);
                    boolean ok = offset == 0 ? svc.writeStart(tmpPath, slice) : svc.writeAppend(tmpPath, slice);
                    if (!ok) {
                        throw new IllegalStateException("[TF_ERR:TMP_WRITE_FAILED]");
                    }
                }
            }

            if (shouldBackup && svc.exists(targetPath)) {
                String candidate = autoBackupPathForFs(targetPath);
                if (candidate != null) {
                    svc.deleteFile(candidate);
                    if (!svc.copyFile(targetPath, candidate)) {
                        throw new IllegalStateException("[TF_ERR:AUTO_BACKUP_FAILED]");
                    }
                    backupPath = candidate;
                }
            }

            if (!svc.renameTo(tmpPath, targetPath)) {
                throw new IllegalStateException("[TF_ERR:OVERWRITE_TARGET_FAILED]");
            }
            return backupPath;
        } catch (Exception e) {
            try {
                svc.deleteFile(tmpPath);
            } catch (Exception ignored) {
                // 忽略临时文件清理失败
            }
            throw e;
        }
    }

    private static String autoBackupPathForFs(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".plr")) {
            return path.substring(0, path.length() - 4) + ".terraflora.plr.bak";
        }
        if (lower.endsWith(".wld")) {
            return path.substring(0, path.length() - 4) + ".terraflora.wld.bak";
        }
        return null;
    }

    private void tryPersistPermission(Uri uri, int intentFlags) {
        int takeFlags = intentFlags & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (takeFlags == 0) {
            takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, takeFlags);
        } catch (SecurityException ignored) {
            // 部分文档提供方不支持持久化授权，忽略即可
        }
    }

    private byte[] readUriBytes(Uri uri, int maxBytes) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        try (InputStream in = resolver.openInputStream(uri);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new IllegalStateException("[TF_ERR:STREAM_OPEN_READ_FAILED]");
            byte[] buf = new byte[IO_BUFFER_SIZE];
            int total = 0;
            while (true) {
                int toRead = buf.length;
                if (maxBytes > 0) {
                    int remaining = maxBytes - total;
                    if (remaining <= 0) break;
                    toRead = Math.min(buf.length, remaining);
                }
                int n = in.read(buf, 0, toRead);
                if (n < 0) break;
                out.write(buf, 0, n);
                total += n;
            }
            return out.toByteArray();
        }
    }

    private void writeUriBytes(Uri uri, byte[] bytes) throws Exception {
        try (OutputStream stream = openTruncatedOutputStream(uri, "[TF_ERR:STREAM_OPEN_WRITE_FAILED]")) {
            stream.write(bytes);
            stream.flush();
        }
    }

    private String queryDisplayName(Uri uri) {
        return queryDisplayNameFromResolver(getContext().getContentResolver(), uri);
    }

    private static String queryDisplayNameFromResolver(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(
            uri,
            new String[] { OpenableColumns.DISPLAY_NAME },
            null,
            null,
            null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return cursor.getString(idx);
            }
        } catch (Exception ignored) {
            // 忽略查询异常
        }
        return uri.getLastPathSegment();
    }

    private static String sanitizeIncomingFileName(String raw) {
        String base = raw != null ? raw.trim() : "";
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[\\r\\n\\t\\u0000/:*?\"<>|]+", "_").trim();
        if (base.isEmpty() || ".".equals(base) || "..".equals(base)) {
            return "save.bin";
        }
        return base;
    }

    private static String inferIncomingKind(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".wld")) return "world";
        if (lower.endsWith(".plr")) return "player";
        return "unknown";
    }

    private static String detectIncomingKind(String initialKind, byte[] head) {
        if (!"unknown".equals(initialKind)) return initialKind;
        if (head != null && head.length >= 11) {
            String magic = new String(head, 4, 7, StandardCharsets.US_ASCII);
            if ("relogic".equals(magic) || "xindong".equals(magic)) {
                return "world";
            }
        }
        return initialKind;
    }

    private static void cleanupOldIncomingFiles(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - INCOMING_CLEANUP_MS;
        for (File file : files) {
            if (file.lastModified() >= cutoff) continue;
            boolean inUse = false;
            for (IncomingStage stage : stagedIncomingMap.values()) {
                if (file.equals(stage.tempFile)) {
                    inUse = true;
                    break;
                }
            }
            if (!inUse) {
                deleteFileQuietly(file);
            }
        }
    }

    private static void deleteFileQuietly(File file) {
        if (file != null && file.exists()) {
            file.delete();
        }
    }

    private static void deleteDirQuietly(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteDirQuietly(child);
                }
            }
        }
        file.delete();
    }

    private void cleanupOldShareFiles(File shareRoot) {
        if (shareRoot == null || !shareRoot.exists()) return;
        File[] children = shareRoot.listFiles();
        if (children == null) return;
        long cutoff = System.currentTimeMillis() - SHARE_CLEANUP_MS;
        for (File child : children) {
            if (child.lastModified() < cutoff) {
                deleteDirQuietly(child);
            }
        }
    }

    private void streamSourceToLocalFile(String sourceUriStr, File destFile) throws Exception {
        if (isFsPath(sourceUriStr)) {
            IShizukuFileService svc = requireShizukuService();
            try (FileOutputStream out = new FileOutputStream(destFile)) {
                long offset = 0L;
                while (true) {
                    byte[] chunk = svc.readChunk(sourceUriStr, offset, SHIZUKU_CHUNK_SIZE);
                    if (chunk == null) {
                        throw new IllegalStateException("[TF_ERR:READ_PATH_FAILED|" + sourceUriStr + "]");
                    }
                    if (chunk.length == 0) break;
                    out.write(chunk);
                    offset += chunk.length;
                    if (chunk.length < SHIZUKU_CHUNK_SIZE) break;
                }
                out.flush();
            }
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        try (InputStream in = resolver.openInputStream(Uri.parse(sourceUriStr));
             FileOutputStream out = new FileOutputStream(destFile)) {
            if (in == null) {
                throw new IllegalStateException("[TF_ERR:STREAM_OPEN_SOURCE_FAILED]");
            }
            byte[] buf = new byte[IO_BUFFER_SIZE];
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n > 0) out.write(buf, 0, n);
            }
            out.flush();
        }
    }

    private static boolean isSafeFsPath(String path) {
        if (path == null || !path.startsWith("/") || path.indexOf('\0') >= 0) return false;
        String[] segments = path.split("/");
        for (String seg : segments) {
            if ("..".equals(seg)) return false;
        }
        return true;
    }

    private static String normalizeFsDir(String path) {
        String normalized = path.replaceAll("/+", "/").replaceAll("/+$", "");
        return normalized.isEmpty() ? "/" : normalized;
    }

    private static String autoBackupFileName(String fileName) {
        String candidate = autoBackupPathForFs(fileName);
        return candidate != null ? candidate : (fileName + ".terraflora.bak");
    }

    private static String copyShizukuAtomic(
        IShizukuFileService svc,
        String sourcePath,
        String targetPath,
        boolean shouldBackup
    ) throws Exception {
        String tmpPath = targetPath + TMP_SUFFIX + "." + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String backupPath = null;
        try {
            svc.deleteFile(tmpPath);
            if (!svc.copyFile(sourcePath, tmpPath)) {
                throw new IllegalStateException("[TF_ERR:TMP_COPY_FAILED]");
            }
            if (shouldBackup && svc.exists(targetPath)) {
                String candidate = autoBackupFileName(targetPath);
                svc.deleteFile(candidate);
                if (!svc.copyFile(targetPath, candidate)) {
                    throw new IllegalStateException("[TF_ERR:AUTO_BACKUP_FAILED]");
                }
                backupPath = candidate;
            }
            if (!svc.renameTo(tmpPath, targetPath)) {
                throw new IllegalStateException("[TF_ERR:WRITE_TARGET_FAILED]");
            }
            return backupPath;
        } catch (Exception e) {
            try {
                svc.deleteFile(tmpPath);
            } catch (Exception ignored) {
                // 忽略临时文件清理失败
            }
            throw e;
        }
    }

    private static String[] splitFileNameAndExt(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot > 0 && dot < fileName.length() - 1) {
            return new String[] { fileName.substring(0, dot), fileName.substring(dot) };
        }
        return new String[] { fileName, "" };
    }

    private static String resolveUniqueFsName(
        IShizukuFileService svc,
        String baseDir,
        String desiredName,
        String conflictMode
    ) throws Exception {
        String firstPath = baseDir + "/" + desiredName;
        if (!svc.exists(firstPath) || "overwrite".equals(conflictMode)) return desiredName;
        String[] parts = splitFileNameAndExt(desiredName);
        for (int i = 1; i <= 999; i++) {
            String candidate = parts[0] + " (" + i + ")" + parts[1];
            if (!svc.exists(baseDir + "/" + candidate)) {
                return candidate;
            }
        }
        throw new IllegalStateException("[TF_ERR:TOO_MANY_DUPLICATE_FILES]");
    }

    private static String resolveUniqueSafName(
        DocumentFile tree,
        String desiredName,
        String conflictMode
    ) {
        DocumentFile first = tree.findFile(desiredName);
        if (first == null || !first.exists() || "overwrite".equals(conflictMode)) return desiredName;
        String[] parts = splitFileNameAndExt(desiredName);
        for (int i = 1; i <= 999; i++) {
            String candidate = parts[0] + " (" + i + ")" + parts[1];
            DocumentFile probe = tree.findFile(candidate);
            if (probe == null || !probe.exists()) {
                return candidate;
            }
        }
        throw new IllegalStateException("[TF_ERR:TOO_MANY_DUPLICATE_FILES]");
    }

    private static int readChunkFully(InputStream in, byte[] buf) throws Exception {
        int total = 0;
        while (total < buf.length) {
            int n = in.read(buf, total, buf.length - total);
            if (n < 0) break;
            total += n;
        }
        return total;
    }

    private static String streamFileToShizukuAtomic(
        IShizukuFileService svc,
        File sourceFile,
        String targetPath,
        boolean shouldBackup,
        byte[] magicBytes,
        int magicOffset
    ) throws Exception {
        String tmpPath = targetPath + TMP_SUFFIX + "." + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String backupPath = null;
        try {
            svc.deleteFile(tmpPath);
            byte[] buf = new byte[SHIZUKU_CHUNK_SIZE];
            try (InputStream in = new FileInputStream(sourceFile)) {
                int chunkIndex = 0;
                while (true) {
                    int len = readChunkFully(in, buf);
                    if (len == 0) {
                        if (chunkIndex == 0 && !svc.writeStart(tmpPath, new byte[0])) {
                            throw new IllegalStateException("[TF_ERR:TMP_CREATE_FAILED]");
                        }
                        break;
                    }
                    byte[] slice = Arrays.copyOf(buf, len);
                    if (chunkIndex == 0 && magicBytes != null && magicOffset >= 0 && magicOffset + magicBytes.length <= len) {
                        System.arraycopy(magicBytes, 0, slice, magicOffset, magicBytes.length);
                    }
                    boolean ok = chunkIndex == 0 ? svc.writeStart(tmpPath, slice) : svc.writeAppend(tmpPath, slice);
                    if (!ok) {
                        throw new IllegalStateException("[TF_ERR:TMP_WRITE_FAILED]");
                    }
                    chunkIndex++;
                }
            }

            if (shouldBackup && svc.exists(targetPath)) {
                String candidate = autoBackupPathForFs(targetPath);
                if (candidate != null) {
                    svc.deleteFile(candidate);
                    if (!svc.copyFile(targetPath, candidate)) {
                        throw new IllegalStateException("[TF_ERR:AUTO_BACKUP_FAILED]");
                    }
                    backupPath = candidate;
                }
            }

            if (!svc.renameTo(tmpPath, targetPath)) {
                throw new IllegalStateException("[TF_ERR:OVERWRITE_TARGET_FAILED]");
            }
            return backupPath;
        } catch (Exception e) {
            try {
                svc.deleteFile(tmpPath);
            } catch (Exception ignored) {
                // 忽略临时文件清理失败
            }
            throw e;
        }
    }

    private OutputStream openTruncatedOutputStream(Uri uri, String errorMessage) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        OutputStream out = null;
        try {
            out = resolver.openOutputStream(uri, "wt");
        } catch (Exception ignored) {
            out = null;
        }
        if (out == null) {
            out = resolver.openOutputStream(uri, "w");
        }
        if (out == null) throw new IllegalStateException(errorMessage);
        return out;
    }

    private void streamFileToUri(File sourceFile, Uri targetUri, byte[] magicBytes, int magicOffset) throws Exception {
        try (
            InputStream in = new FileInputStream(sourceFile);
            OutputStream stream = openTruncatedOutputStream(targetUri, "[TF_ERR:STREAM_OPEN_WRITE_FAILED]")
        ) {
            byte[] buf = new byte[SHIZUKU_CHUNK_SIZE];
            int chunkIndex = 0;
            while (true) {
                int len = readChunkFully(in, buf);
                if (len == 0) break;
                if (chunkIndex == 0 && magicBytes != null && magicOffset >= 0 && magicOffset + magicBytes.length <= len) {
                    System.arraycopy(magicBytes, 0, buf, magicOffset, magicBytes.length);
                }
                stream.write(buf, 0, len);
                chunkIndex++;
            }
            stream.flush();
        }
    }

    private void copyUriToUri(Uri srcUri, Uri dstUri) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        try (
            InputStream in = resolver.openInputStream(srcUri);
            OutputStream stream = openTruncatedOutputStream(dstUri, "[TF_ERR:STREAM_OPEN_BACKUP_WRITE_FAILED]")
        ) {
            if (in == null) throw new IllegalStateException("[TF_ERR:STREAM_OPEN_BACKUP_FAILED]");
            byte[] buf = new byte[IO_BUFFER_SIZE];
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n > 0) stream.write(buf, 0, n);
            }
            stream.flush();
        }
    }

    private void emitUpdateProgress(String phase, long downloaded, long total) {
        JSObject payload = new JSObject();
        payload.put("phase", phase);
        payload.put("downloaded", downloaded);
        payload.put("total", total);
        int percent = total > 0 ? (int) Math.min(100, Math.round((downloaded * 100.0) / total)) : 0;
        payload.put("percent", percent);
        notifyListeners("updateDownloadProgress", payload);
    }

    private String launchApkInstaller(File apkFile) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            return "need_install_permission";
        }
        Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(installIntent);
        return "installing";
    }

    private HttpURLConnection openHttpsConnection(String urlStr, int readTimeoutMs) throws Exception {
        String currentUrl = urlStr;
        int redirects = 0;
        while (true) {
            URL url = new URL(currentUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IllegalStateException("[TF_ERR:HTTPS_ONLY]");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestProperty("User-Agent", "TerraFlora-Updater");
            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                if (++redirects > 5) {
                    conn.disconnect();
                    throw new IllegalStateException("[TF_ERR:TOO_MANY_REDIRECTS]");
                }
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IllegalStateException("[TF_ERR:REDIRECT_NO_LOCATION]");
                }
                URL nextUrl = new URL(url, loc);
                if (!"https".equalsIgnoreCase(nextUrl.getProtocol())) {
                    throw new IllegalStateException("[TF_ERR:REDIRECT_HTTPS_ONLY]");
                }
                currentUrl = nextUrl.toString();
                continue;
            }
            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IllegalStateException("HTTP " + code);
            }
            return conn;
        }
    }

    @PluginMethod
    public void fetchHttpsText(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || !urlStr.startsWith("https://")) {
            call.reject("[TF_ERR:HTTPS_REQUEST_ONLY]");
            return;
        }
        Thread worker = new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openHttpsConnection(urlStr, 10000);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int total = 0;
                try (InputStream in = conn.getInputStream()) {
                    int n;
                    while ((n = in.read(buf)) >= 0) {
                        if (n == 0) continue;
                        total += n;
                        if (total > 65536) {
                            throw new IllegalStateException("[TF_ERR:RESPONSE_TOO_LARGE]");
                        }
                        out.write(buf, 0, n);
                    }
                }
                call.resolve(new JSObject().put("text", out.toString(StandardCharsets.UTF_8.name())));
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "[TF_ERR:REQUEST_FAILED_GENERIC]", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "terraflora-fetch-text");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        String urlStr = call.getString("url");
        String fileName = sanitizeExportFileName(call.getString("fileName", "TerraFlora-update.apk"));
        String rawSha = call.getString("expectedSha256", "");
        String expectedSha = rawSha == null ? "" : rawSha.trim().toLowerCase(Locale.ROOT);

        if (urlStr == null || !urlStr.startsWith("https://")) {
            call.reject("[TF_ERR:UPDATE_HTTPS_ONLY]");
            return;
        }
        if (!updateDownloadRunning.compareAndSet(false, true)) {
            call.reject("[TF_ERR:UPDATE_IN_PROGRESS]");
            return;
        }

        Thread worker = new Thread(() -> {
            File tmpFile = null;
            HttpURLConnection conn = null;
            try {
                File updateDir = new File(getContext().getCacheDir(), "updates");
                if (!updateDir.exists() && !updateDir.mkdirs()) {
                    throw new IllegalStateException("[TF_ERR:UPDATE_CACHE_DIR_FAILED]");
                }
                File[] oldFiles = updateDir.listFiles();
                if (oldFiles != null) {
                    for (File f : oldFiles) {
                        if (f.isFile()) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }

                conn = openHttpsConnection(urlStr, 30000);

                long total = conn.getContentLengthLong();
                tmpFile = new File(updateDir, fileName + ".tmp");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long downloaded = 0L;
                long lastNotifyAt = 0L;
                emitUpdateProgress("downloading", 0L, total);

                try (
                    InputStream in = conn.getInputStream();
                    FileOutputStream fos = new FileOutputStream(tmpFile)
                ) {
                    byte[] buf = new byte[IO_BUFFER_SIZE];
                    int n;
                    while ((n = in.read(buf)) >= 0) {
                        if (n == 0) continue;
                        fos.write(buf, 0, n);
                        digest.update(buf, 0, n);
                        downloaded += n;
                        long now = System.currentTimeMillis();
                        if (now - lastNotifyAt >= 150) {
                            lastNotifyAt = now;
                            emitUpdateProgress("downloading", downloaded, total);
                        }
                    }
                    fos.flush();
                }

                if (downloaded < 1024L * 1024L) {
                    throw new IllegalStateException("[TF_ERR:UPDATE_APK_TOO_SMALL]");
                }
                emitUpdateProgress("verifying", downloaded, Math.max(total, downloaded));

                byte[] hashBytes = digest.digest();
                StringBuilder hexSb = new StringBuilder(hashBytes.length * 2);
                for (byte hb : hashBytes) {
                    hexSb.append(String.format(Locale.ROOT, "%02x", hb & 0xff));
                }
                String actualSha = hexSb.toString();
                if (!expectedSha.isEmpty() && !expectedSha.equals(actualSha)) {
                    throw new IllegalStateException("[TF_ERR:UPDATE_APK_SHA_MISMATCH]");
                }

                File apkFile = new File(updateDir, fileName);
                if (apkFile.exists() && !apkFile.delete()) {
                    throw new IllegalStateException("[TF_ERR:UPDATE_APK_CLEAN_OLD_FAILED]");
                }
                if (!tmpFile.renameTo(apkFile)) {
                    throw new IllegalStateException("[TF_ERR:UPDATE_APK_SAVE_FAILED]");
                }
                tmpFile = null;

                PackageInfo pkgInfo = getContext().getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
                if (pkgInfo == null || !getContext().getPackageName().equals(pkgInfo.packageName)) {
                    //noinspection ResultOfMethodCallIgnored
                    apkFile.delete();
                    throw new IllegalStateException("[TF_ERR:UPDATE_APK_INVALID]");
                }

                pendingInstallApk = apkFile;
                emitUpdateProgress("installing", downloaded, Math.max(total, downloaded));
                String status = launchApkInstaller(apkFile);
                call.resolve(new JSObject().put("status", status).put("sha256", actualSha));
            } catch (Exception e) {
                if (tmpFile != null && tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                call.reject(e.getMessage() != null ? e.getMessage() : "[TF_ERR:UPDATE_GENERIC_FAILED]", e);
            } finally {
                if (conn != null) conn.disconnect();
                updateDownloadRunning.set(false);
            }
        }, "terraflora-update-download");
        worker.setDaemon(true);
        worker.start();
    }

    @PluginMethod
    public void installDownloadedUpdate(PluginCall call) {
        File apkFile = pendingInstallApk;
        if (apkFile == null || !apkFile.isFile()) {
            call.reject("[TF_ERR:UPDATE_APK_NONE_PENDING]");
            return;
        }
        try {
            String status = launchApkInstaller(apkFile);
            call.resolve(new JSObject().put("status", status));
        } catch (Exception e) {
            call.reject("[TF_ERR:UPDATE_APK_INSTALLER_FAILED] " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void webdavRequest(PluginCall call) {
        String method = call.getString("method", "GET");
        String url = call.getString("url", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        String depth = call.getString("depth", null);
        String contentType = call.getString("contentType", null);
        String bodyBase64 = call.getString("bodyBase64", null);

        if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) {
            call.reject("WebDAV URL must start with http:// or https://");
            return;
        }

        Thread worker = new Thread(() -> {
            try {
                OkHttpClient client = new OkHttpClient.Builder()
                    .connectTimeout(15, TimeUnit.SECONDS)
                    .readTimeout(120, TimeUnit.SECONDS)
                    .writeTimeout(120, TimeUnit.SECONDS)
                    .build();

                Request.Builder reqBuilder = new Request.Builder()
                    .url(url)
                    .header("Authorization", Credentials.basic(username != null ? username : "", password != null ? password : "", StandardCharsets.UTF_8))
                    .header("User-Agent", "TerraFlora-WebDAV");

                if (depth != null && !depth.isEmpty()) {
                    reqBuilder.header("Depth", depth);
                }

                String upperMethod = (method != null ? method.trim() : "GET").toUpperCase(java.util.Locale.ROOT);
                RequestBody reqBody = null;
                if (bodyBase64 != null && !bodyBase64.isEmpty()) {
                    byte[] rawBody = Base64.decode(bodyBase64, Base64.DEFAULT);
                    MediaType mt = contentType != null && !contentType.isEmpty() ? MediaType.parse(contentType) : null;
                    reqBody = RequestBody.create(rawBody, mt);
                } else if ("PUT".equals(upperMethod) || "POST".equals(upperMethod) || "PROPFIND".equals(upperMethod)) {
                    MediaType mt = contentType != null && !contentType.isEmpty() ? MediaType.parse(contentType) : null;
                    reqBody = RequestBody.create(new byte[0], mt);
                }
                reqBuilder.method(upperMethod, reqBody);

                try (Response resp = client.newCall(reqBuilder.build()).execute()) {
                    int status = resp.code();
                    boolean ok = resp.isSuccessful();
                    ResponseBody body = resp.body();
                    final long MAX_WEBDAV_BYTES = 1024L * 1024L * 1024L;
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    if (body != null) {
                        try (InputStream in = body.byteStream()) {
                            byte[] chunk = new byte[32 * 1024];
                            long totalRead = 0;
                            int n;
                            while ((n = in.read(chunk)) >= 0) {
                                totalRead += n;
                                if (totalRead > MAX_WEBDAV_BYTES) {
                                    call.reject("WebDAV response exceeds 1 GB limit");
                                    return;
                                }
                                if (n > 0) baos.write(chunk, 0, n);
                            }
                        }
                    }
                    byte[] respBytes = baos.toByteArray();
                    JSObject out = new JSObject();
                    out.put("status", status);
                    out.put("ok", ok);
                    out.put("bodyBase64", Base64.encodeToString(respBytes, Base64.NO_WRAP));
                    if (!ok) {
                        out.put("error", "HTTP " + status);
                    }
                    call.resolve(out);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "WebDAV request failed", e);
            }
        }, "terraflora-webdav");
        worker.setDaemon(true);
        worker.start();
    }
}
