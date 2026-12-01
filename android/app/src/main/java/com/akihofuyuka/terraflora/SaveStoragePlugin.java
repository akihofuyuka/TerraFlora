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
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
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
            throw new IllegalStateException("Shizuku 服务未启动，请先在 Shizuku App 中启动服务");
        }
        if (Shizuku.isPreV11()) {
            throw new IllegalStateException("当前 Shizuku 版本过低，请升级到 v11 及以上版本");
        }
        if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
            throw new IllegalStateException("尚未授予 Shizuku 权限，请点击“Shizuku 授权”");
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
                throw new IllegalStateException("连接 Shizuku 文件服务超时，请确认 Shizuku 仍在运行");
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
            call.reject("Shizuku 服务未启动，请先打开 Shizuku App 启动服务");
            return;
        }
        if (Shizuku.isPreV11()) {
            call.reject("当前 Shizuku 版本过低，请升级到 v11 及以上版本");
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
            call.reject("发起 Shizuku 授权失败: " + e.getMessage());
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
                if (svc.isDirectory(globalPath)) {
                    sources.put(
                        new JSObject()
                            .put("id", "global")
                            .put("label", "国际服")
                            .put("path", globalPath)
                            .put("edition", "relogic")
                            .put("isCustom", false)
                    );
                }

                List<String> subDirs = svc.listSubDirs(CN_BASE);
                List<String> cnAccounts = new ArrayList<>();
                if (subDirs != null) {
                    for (String name : subDirs) {
                        if (name != null && name.matches("\\d+") && svc.isDirectory(CN_BASE + "/" + name + "/" + subDir)) {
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
        if (isFsPath(uriStr)) {
            try {
                IShizukuFileService svc = requireShizukuService();
                if (!svc.isDirectory(uriStr)) {
                    call.reject("目录不存在或无法读取: " + uriStr);
                    return;
                }
                String base = uriStr.replaceAll("/+$", "");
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
                call.reject("通过 Shizuku 读取目录失败: " + e.getMessage(), e);
            }
            return;
        }
        try {
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (tree == null || !tree.exists() || !tree.canRead()) {
                call.reject("无权访问已选文件夹，请重新授权");
                return;
            }
            JSArray entries = new JSArray();
            for (DocumentFile child : tree.listFiles()) {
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
            call.reject("读取目录失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void readSaveBytes(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("缺少文件 URI");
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
            call.reject("读取文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeSaveBytes(PluginCall call) {
        String uriStr = call.getString("uri");
        String b64 = call.getString("base64");
        boolean backup = Boolean.TRUE.equals(call.getBoolean("backup", true));
        if (uriStr == null || uriStr.isEmpty() || b64 == null) {
            call.reject("缺少写入参数");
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
            call.reject("写入文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void upsertChildInTree(PluginCall call) {
        String treeUriStr = call.getString("treeUri");
        String fileName = call.getString("fileName");
        String b64 = call.getString("base64");
        if (treeUriStr == null || treeUriStr.isEmpty() || fileName == null || fileName.isEmpty() || b64 == null) {
            call.reject("缺少目录写入参数");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (isFsPath(treeUriStr)) {
                String targetPath = treeUriStr.replaceAll("/+$", "") + "/" + fileName;
                writeShizukuAtomic(requireShizukuService(), targetPath, bytes, false);
                call.resolve(new JSObject().put("uri", targetPath).put("name", fileName));
                return;
            }
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(treeUriStr));
            if (tree == null || !tree.exists() || !tree.canWrite()) {
                call.reject("当前目录没有写入权限");
                return;
            }
            DocumentFile target = tree.findFile(fileName);
            if (target == null || !target.exists()) {
                target = tree.createFile("application/octet-stream", fileName);
            }
            if (target == null) {
                call.reject("无法在目录内创建文件: " + fileName);
                return;
            }
            writeUriBytes(target.getUri(), bytes);
            call.resolve(
                new JSObject()
                    .put("uri", target.getUri().toString())
                    .put("name", target.getName() != null ? target.getName() : fileName)
            );
        } catch (Exception e) {
            call.reject("写入目录文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void renameUri(PluginCall call) {
        String uriStr = call.getString("uri");
        String newName = call.getString("newName");
        if (uriStr == null || uriStr.isEmpty() || newName == null || newName.isEmpty()) {
            call.reject("缺少重命名参数");
            return;
        }
        try {
            if (isFsPath(uriStr)) {
                int slash = uriStr.lastIndexOf('/');
                String parent = slash >= 0 ? uriStr.substring(0, slash) : "";
                String newPath = parent + "/" + newName;
                IShizukuFileService svc = requireShizukuService();
                if (!svc.renameTo(uriStr, newPath)) {
                    call.reject("重命名失败");
                    return;
                }
                call.resolve(new JSObject().put("uri", newPath).put("name", newName));
                return;
            }
            Uri uri = Uri.parse(uriStr);
            Uri renamed = DocumentsContract.renameDocument(getContext().getContentResolver(), uri, newName);
            if (renamed == null) {
                call.reject("重命名失败");
                return;
            }
            call.resolve(new JSObject().put("uri", renamed.toString()).put("name", newName));
        } catch (Exception e) {
            call.reject("重命名失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deleteUri(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("缺少文件 URI");
            return;
        }
        try {
            if (isFsPath(uriStr)) {
                if (!requireShizukuService().deleteFile(uriStr)) {
                    call.reject("删除文件失败");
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
                call.reject("删除文件失败");
                return;
            }
            call.resolve(new JSObject().put("deleted", true));
        } catch (Exception e) {
            call.reject("删除文件失败: " + e.getMessage(), e);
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
            call.reject("读取所选文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void saveBytesAs(PluginCall call) {
        String defaultName = call.getString("defaultName", "save.bin");
        String b64 = call.getString("base64");
        if (b64 == null) {
            call.reject("缺少导出内容");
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
            call.reject("导出文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("缺少复制内容");
            return;
        }
        String label = call.getString("label", "TerraFlora");
        mainHandler.post(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm == null) {
                    call.reject("系统剪贴板服务不可用");
                    return;
                }
                cm.setPrimaryClip(ClipData.newPlainText(label != null && !label.isEmpty() ? label : "TerraFlora", text));
                call.resolve(new JSObject().put("copied", true));
            } catch (Exception e) {
                call.reject("写入系统剪贴板失败: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("缺少分享内容");
            return;
        }
        String title = call.getString("title", "TerraFlora 诊断报告");
        String safeTitle = title != null && !title.isEmpty() ? title : "TerraFlora 诊断报告";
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
                call.reject("拉起系统分享失败: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void saveExportFile(PluginCall call) {
        String rawName = call.getString("fileName", "export.bin");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String category = call.getString("category", "json");
        String b64 = call.getString("base64");
        if (b64 == null) {
            call.reject("缺少导出内容");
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
                    call.reject("创建系统导出文件失败");
                    return;
                }
                try {
                    try (OutputStream out = resolver.openOutputStream(itemUri, "w")) {
                        if (out == null) throw new IllegalStateException("无法打开写入流");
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
                throw new IllegalStateException("无法创建导出目录");
            }
            File dest = nextAvailableFile(targetDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(dest)) {
                fos.write(bytes);
                fos.flush();
            }
            call.resolve(new JSObject().put("saved", true).put("location", dest.getAbsolutePath()));
        } catch (Exception e) {
            call.reject("保存导出文件失败: " + e.getMessage(), e);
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
                throw new IllegalStateException("无法读取文件: " + path);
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
                    throw new IllegalStateException("创建临时文件失败");
                }
            } else {
                for (int offset = 0; offset < bytes.length; offset += SHIZUKU_CHUNK_SIZE) {
                    int len = Math.min(SHIZUKU_CHUNK_SIZE, bytes.length - offset);
                    byte[] slice = new byte[len];
                    System.arraycopy(bytes, offset, slice, 0, len);
                    boolean ok = offset == 0 ? svc.writeStart(tmpPath, slice) : svc.writeAppend(tmpPath, slice);
                    if (!ok) {
                        throw new IllegalStateException("写入临时文件失败");
                    }
                }
            }

            if (shouldBackup && svc.exists(targetPath)) {
                String candidate = autoBackupPathForFs(targetPath);
                if (candidate != null) {
                    svc.deleteFile(candidate);
                    if (!svc.copyFile(targetPath, candidate)) {
                        throw new IllegalStateException("创建自动备份失败");
                    }
                    backupPath = candidate;
                }
            }

            if (!svc.renameTo(tmpPath, targetPath)) {
                throw new IllegalStateException("覆盖目标文件失败");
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
            if (in == null) throw new IllegalStateException("无法打开输入流");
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
        if (out == null) throw new IllegalStateException("无法打开写入流");
        try (OutputStream stream = out) {
            stream.write(bytes);
            stream.flush();
        }
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(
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
}
