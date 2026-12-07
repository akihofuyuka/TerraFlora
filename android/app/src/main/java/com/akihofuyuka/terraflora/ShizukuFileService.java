package com.akihofuyuka.terraflora;

import android.content.Context;
import androidx.annotation.Keep;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.RandomAccessFile;
import java.util.ArrayList;
import java.util.List;

public class ShizukuFileService extends IShizukuFileService.Stub {

    @Keep
    public ShizukuFileService() {
        super();
    }

    @Keep
    public ShizukuFileService(@SuppressWarnings("unused") Context context) {
        super();
    }

    @Override
    public void destroy() {
        System.exit(0);
    }

    @Override
    public boolean isDirectory(String path) {
        if (path == null || path.isEmpty()) return false;
        File dir = new File(path);
        return dir.isDirectory() && dir.canRead();
    }

    @Override
    public boolean exists(String path) {
        if (path == null || path.isEmpty()) return false;
        return new File(path).exists();
    }

    @Override
    public List<String> listFiles(String dirPath) {
        List<String> out = new ArrayList<>();
        if (dirPath == null || dirPath.isEmpty()) return out;
        File dir = new File(dirPath);
        File[] children = dir.listFiles();
        if (children == null) return out;
        for (File child : children) {
            if (!child.isFile()) continue;
            String name = child.getName();
            if (name == null || name.isEmpty()) continue;
            out.add(Math.max(0L, child.lastModified()) + "|" + Math.max(0L, child.length()) + "|" + name);
        }
        return out;
    }

    @Override
    public byte[] readChunk(String path, long offset, int length) {
        if (path == null || path.isEmpty() || length <= 0 || offset < 0) return new byte[0];
        File file = new File(path);
        if (!file.isFile()) return new byte[0];
        try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
            long fileLen = raf.length();
            if (offset >= fileLen) return new byte[0];
            int toRead = (int) Math.min(length, fileLen - offset);
            raf.seek(offset);
            byte[] buf = new byte[toRead];
            int total = 0;
            while (total < toRead) {
                int n = raf.read(buf, total, toRead - total);
                if (n < 0) break;
                total += n;
            }
            if (total == buf.length) return buf;
            byte[] trimmed = new byte[total];
            System.arraycopy(buf, 0, trimmed, 0, total);
            return trimmed;
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public boolean writeStart(String path, byte[] chunk) {
        return writeInternal(path, chunk, false);
    }

    @Override
    public boolean writeAppend(String path, byte[] chunk) {
        return writeInternal(path, chunk, true);
    }

    private boolean writeInternal(String path, byte[] chunk, boolean append) {
        if (path == null || path.isEmpty()) return false;
        File target = new File(path);
        File parent = target.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            return false;
        }
        try (FileOutputStream out = new FileOutputStream(target, append)) {
            if (chunk != null && chunk.length > 0) {
                out.write(chunk);
            }
            out.flush();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public boolean renameTo(String oldPath, String newPath) {
        if (oldPath == null || newPath == null) return false;
        File src = new File(oldPath);
        File dst = new File(newPath);
        if (!src.exists()) return false;
        if (src.getAbsolutePath().equals(dst.getAbsolutePath())) return true;
        File parent = src.getParentFile();
        if (src.getAbsolutePath().equalsIgnoreCase(dst.getAbsolutePath())) {
            String[] names = parent != null ? parent.list() : null;
            if (names != null) {
                for (String n : names) {
                    if (n.equals(dst.getName())) {
                        return false;
                    }
                }
            }
            File tmp = new File(parent, "." + src.getName() + ".tf_case_" + System.currentTimeMillis());
            if (!src.renameTo(tmp)) return false;
            if (tmp.renameTo(dst)) return true;
            tmp.renameTo(src);
            return false;
        }
        if (dst.exists()) {
            if (src.isDirectory() || dst.isDirectory()) return false;
            if (!dst.delete()) return false;
        }
        return src.renameTo(dst);
    }

    @Override
    public boolean copyFile(String srcPath, String dstPath) {
        if (srcPath == null || dstPath == null) return false;
        File src = new File(srcPath);
        File dst = new File(dstPath);
        if (!src.isFile()) return false;
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            return false;
        }
        try (FileInputStream in = new FileInputStream(src);
             FileOutputStream out = new FileOutputStream(dst, false)) {
            byte[] buf = new byte[32 * 1024];
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n > 0) out.write(buf, 0, n);
            }
            out.flush();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public boolean deleteFile(String path) {
        if (path == null || path.isEmpty()) return false;
        File file = new File(path);
        return !file.exists() || file.delete();
    }

    @Override
    public List<String> listSubDirs(String dirPath) {
        List<String> out = new ArrayList<>();
        if (dirPath == null || dirPath.isEmpty()) return out;
        File dir = new File(dirPath);
        File[] children = dir.listFiles();
        if (children == null) return out;
        for (File child : children) {
            if (!child.isDirectory() || !child.canRead()) continue;
            String name = child.getName();
            if (name != null && !name.isEmpty()) out.add(name);
        }
        return out;
    }
}
