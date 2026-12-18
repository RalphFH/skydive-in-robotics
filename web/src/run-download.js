// One Download action for both arms and all observation modes.
(() => {
  'use strict';
  const local = location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname)
    ? document.documentElement.dataset.runFolder : null;
  const picker = !local && typeof window.showDirectoryPicker === 'function';
  let directory;

  async function store(name, log, video) {
    const response = await fetch('/runs', {
      method: 'POST', mode: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Run-Name': name, 'X-Log-Bytes': String(log.size) },
      body: new Blob([log, video]),
    });
    if (!response.ok) throw Error('Save failed');
    const result = await response.json();
    if (!result.ok || !result.folder) throw Error('Missing confirmation');
    return 'Saved to ' + local + '/' + result.folder;
  }

  async function writeFolder(name, files) {
    if (!directory || await directory.queryPermission({ mode: 'readwrite' }) !== 'granted') {
      directory = await window.showDirectoryPicker({ id: 'skydive-runs', mode: 'readwrite' });
    }
    // Keep a previous run intact if a name already exists.
    let folderName = name;
    for (let n = 2; ; n++) {
      try { await directory.getDirectoryHandle(folderName); }
      catch (error) {
        if (error.name === 'NotFoundError') break;
        throw error;
      }
      folderName = name + '-' + n;
    }
    const folder = await directory.getDirectoryHandle(folderName, { create: true });
    for (const [filename, blob] of files) {
      const file = await folder.getFileHandle(filename, { create: true });
      const stream = await file.createWritable();
      await blob.stream().pipeTo(stream);
    }
    return 'Saved to ' + directory.name + '/' + folderName;
  }

  // Static sites on browsers without directory access get a single stored ZIP.
  // Stream the checksum so we need no second full copy of a long recording.
  async function zip(files) {
    const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
      for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
      return n;
    });
    const parts = [], central = [];
    let offset = 0, indexSize = 0;
    const now = new Date();
    for (const [filename, blob] of files) {
      if (offset + blob.size > 0xffffffff - 1024) throw Error('Recording too large for ZIP');
      const reader = blob.stream().getReader();
      let crc = -1;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (let i = 0; i < value.length; i++) crc = crcTable[(crc ^ value[i]) & 255] ^ (crc >>> 8);
      }
      const path = new TextEncoder().encode(filename);
      const entry = new DataView(new ArrayBuffer(30));
      entry.setUint32(0, 0x04034b50, true);
      entry.setUint16(4, 20, true);
      entry.setUint16(6, 0x800, true);
      entry.setUint16(10, now.getHours() * 2048 + now.getMinutes() * 32 + (now.getSeconds() >> 1), true);
      entry.setUint16(12, (now.getFullYear() - 1980) * 512 + (now.getMonth() + 1) * 32 + now.getDate(), true);
      entry.setUint32(14, ~crc, true);
      entry.setUint32(18, blob.size, true);
      entry.setUint32(22, blob.size, true);
      entry.setUint16(26, path.length, true);
      const index = new DataView(new ArrayBuffer(46));
      index.setUint32(0, 0x02014b50, true);
      index.setUint16(4, 20, true);
      new Uint8Array(index.buffer, 6, 26).set(new Uint8Array(entry.buffer, 4));
      index.setUint32(42, offset, true);
      parts.push(entry, path, blob);
      central.push(index, path);
      offset += entry.byteLength + path.length + blob.size;
      indexSize += index.byteLength + path.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, indexSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }

  async function save(name, report, video) {
    const log = new Blob([JSON.stringify(report)], { type: 'application/json' });
    if (local) return store(name, log, video);
    const files = [];
    if (video.size) {
      if (!/^video\/mp4(?:;|$)/i.test(video.type)) throw Error('MP4 recording required');
      files.push([name + '.mp4', video]);
    }
    files.push([name + '.json', log]);
    if (picker) {
      try { return await writeFolder(name, files); }
      catch (error) {
        directory = null; // Allow a new destination when retrying a failed write.
        throw error;
      }
    }
    const link = document.createElement('a');
    link.download = name + (video.size ? '.zip' : '.json');
    link.href = URL.createObjectURL(video.size ? await zip(files) : log);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return 'Download requested. Check your browser for ' + link.download;
  }

  window.RunDownload = {
    save, canConvert: Boolean(local),
    hint: () => local ? 'Save this run to ' + local :
      picker ? 'Choose a folder for your runs. Each run gets its own subfolder.' : 'Save this run as a single download.',
  };
})();
