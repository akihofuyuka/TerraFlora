package com.akihofuyuka.terraflora;

interface IShizukuFileService {
    void destroy();
    boolean isDirectory(String path);
    boolean exists(String path);
    List<String> listFiles(String dirPath);
    List<String> listSubDirs(String dirPath);
    byte[] readChunk(String path, long offset, int length);
    boolean writeStart(String path, in byte[] chunk);
    boolean writeAppend(String path, in byte[] chunk);
    boolean renameTo(String oldPath, String newPath);
    boolean copyFile(String srcPath, String dstPath);
    boolean deleteFile(String path);
}
