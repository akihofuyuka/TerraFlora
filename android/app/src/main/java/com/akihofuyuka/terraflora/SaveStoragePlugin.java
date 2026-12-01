package com.akihofuyuka.terraflora;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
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
import java.io.InputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "SaveStorage")
public class SaveStoragePlugin extends Plugin {

    private static final int IO_BUFFER_SIZE = 32 * 1024;

    @PluginMethod
    public void pickSaveFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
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
            call.resolve(new JSObject().put("accessible", false));
            return;
        }
        try {
            DocumentFile tree = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            boolean ok = tree != null && tree.exists() && tree.canRead();
            call.resolve(new JSObject().put("accessible", ok));
        } catch (Exception e) {
            call.resolve(new JSObject().put("accessible", false));
        }
    }

    @PluginMethod
    public void listSavesIn(PluginCall call) {
        String uriStr = call.getString("uri", "");
        if (uriStr == null || uriStr.isEmpty()) {
            call.resolve(new JSObject().put("entries", new JSArray()));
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
            byte[] data = readUriBytes(Uri.parse(uriStr), limit);
            String b64 = Base64.encodeToString(data, Base64.NO_WRAP);
            call.resolve(new JSObject().put("base64", b64));
        } catch (Exception e) {
            call.reject("读取文件失败: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeSaveBytes(PluginCall call) {
        String uriStr = call.getString("uri");
        String b64 = call.getString("base64");
        if (uriStr == null || uriStr.isEmpty() || b64 == null) {
            call.reject("缺少写入参数");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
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
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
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
