import { describe, expect, it } from 'vitest';
import { createZip, parseZip } from '@/core/zip';
import { parsePropfindXml } from '../webdav';

describe('zip archive codec', () => {
  it('round-trips UTF-8 Chinese filenames and binary payloads', async () => {
    const plrBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const mapBytes = new Uint8Array(2048);
    for (let i = 0; i < mapBytes.length; i++) mapBytes[i] = i % 17;

    const zipBytes = await createZip([
      { path: 'manifest.json', data: new TextEncoder().encode('{"version":1}') },
      { path: 'Players/角色1.plr', data: plrBytes },
      { path: 'Players/角色1/00000000-0000-4000-8000-000000000001.map', data: mapBytes },
    ]);

    const parsed = await parseZip(zipBytes);
    expect(parsed.map((e) => e.path)).toEqual([
      'manifest.json',
      'Players/角色1.plr',
      'Players/角色1/00000000-0000-4000-8000-000000000001.map',
    ]);
    expect(parsed[1].data).toEqual(plrBytes);
    expect(parsed[2].data).toEqual(mapBytes);
  });

  it('rejects corrupted CRC-32 entries (STORE and DEFLATE) and oversized archives', async () => {
    const zipBytes = await createZip([
      { path: 'Players/TestHero.plr', data: new Uint8Array([10, 20, 30, 40]) },
    ]);

    await expect(parseZip(zipBytes, { maxUncompressedBytes: 2 })).rejects.toThrow(/(size limit|超过安全上限)/i);

    // Flip a byte in the stored payload to trigger CRC-32 mismatch
    const corruptedStore = new Uint8Array(zipBytes);
    const localDataOffset = 30 + 'Players/TestHero.plr'.length;
    corruptedStore[localDataOffset] ^= 0xff;
    await expect(parseZip(corruptedStore)).rejects.toThrow(/CRC-32/i);

    // Deflated entry: tamper with central directory CRC-32 to verify DEFLATE path checks CRC
    const compressible = new Uint8Array(1024).fill(0x41);
    const deflatedZip = await createZip([
      { path: 'Worlds/TestWorld.wld', data: compressible },
    ]);
    await expect(parseZip(deflatedZip, { maxUncompressedBytes: 512 })).rejects.toThrow(/(size limit|超过安全上限)/i);

    const view = new DataView(deflatedZip.buffer, deflatedZip.byteOffset, deflatedZip.byteLength);
    const eocdOffset = deflatedZip.length - 22;
    const centralOffset = view.getUint32(eocdOffset + 16, true);
    const corruptedDeflate = new Uint8Array(deflatedZip);
    corruptedDeflate[centralOffset + 16] ^= 0xff;
    await expect(parseZip(corruptedDeflate)).rejects.toThrow(/CRC-32/i);
  });
});

describe('WebDAV PROPFIND XML parser', () => {
  it('extracts .zip items, ignores 404 empty propstats, and decodes UTF-8 names', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <D:multistatus xmlns:D="DAV:">
        <D:response>
          <D:href>/dav/</D:href>
          <D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
        </D:response>
        <D:response>
          <D:href>/dav/TerraFlora-%E5%A4%87%E4%BB%BD.zip</D:href>
          <D:propstat>
            <D:prop><D:getcontentlength/></D:prop>
            <D:status>HTTP/1.1 404 Not Found</D:status>
          </D:propstat>
          <D:propstat>
            <D:prop>
              <D:getcontentlength>123456</D:getcontentlength>
              <D:getlastmodified>Tue, 22 Dec 2026 16:00:00 GMT</D:getlastmodified>
            </D:prop>
            <D:status>HTTP/1.1 200 OK</D:status>
          </D:propstat>
        </D:response>
        <D:response>
          <D:href>/dav/readme.txt</D:href>
          <D:propstat><D:prop><D:getcontentlength>99</D:getcontentlength></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
        </D:response>
      </D:multistatus>`;

    const items = parsePropfindXml(xml);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('TerraFlora-备份.zip');
    expect(items[0].size).toBe(123456);
    expect(items[0].modifiedMs).toBe(Date.parse('Tue, 22 Dec 2026 16:00:00 GMT'));
  });

  it('decodes XML entities in a single pass without double-unescaping', () => {
    const xml = `<D:multistatus xmlns:D="DAV:">
      <D:response>
        <D:href>/dav/A&amp;B-&amp;lt;1&amp;gt;.zip</D:href>
        <D:propstat><D:prop><D:getcontentlength>42</D:getcontentlength></D:prop></D:propstat>
      </D:response>
    </D:multistatus>`;
    const items = parsePropfindXml(xml);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('A&B-&lt;1&gt;.zip');
    expect(items[0].size).toBe(42);
  });
});
