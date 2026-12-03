import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createConnection } from "node:net";

export async function scannerAvailable() {
  if (!process.env.CLAMAV_HOST) return false;
  return new Promise<boolean>((resolve) => {
    const socket = createConnection({
      host: process.env.CLAMAV_HOST,
      port: Number(process.env.CLAMAV_PORT ?? 3310),
    });
    let reply = "",
      settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(2000, () => finish(false));
    socket.on("error", () => finish(false));
    socket.on("connect", () => socket.write("zPING\0"));
    socket.on("data", (data) => {
      reply += data.toString();
      if (reply.includes("\0")) finish(reply === "PONG\0");
      if (reply.length > 100) finish(false);
    });
    socket.on("end", () => finish(reply === "PONG\0"));
  });
}

export async function scanUpload(buffer: Buffer) {
  const host = process.env.CLAMAV_HOST;
  if (!host) {
    if (process.env.NODE_ENV === "production")
      throw new ServiceUnavailableException(
        "Pemindai berkas wajib untuk lingkungan produksi",
      );
    return;
  }
  const reply = await new Promise<string>((resolve, reject) => {
    const socket = createConnection({
      host,
      port: Number(process.env.CLAMAV_PORT ?? 3310),
    });
    let result = "",
      settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(result.replaceAll("\0", "").trim());
    };
    socket.setTimeout(20000, () => finish(new Error("timeout")));
    socket.on("error", () => finish(new Error("scanner unavailable")));
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let offset = 0; offset < buffer.length; offset += 65536) {
        const chunk = buffer.subarray(offset, offset + 65536),
          size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (chunk) => {
      result += chunk.toString();
      if (result.length > 4096) finish(new Error("invalid response"));
      else if (result.includes("\0")) finish();
    });
    socket.on("end", () => finish());
  }).catch(() => {
    throw new ServiceUnavailableException(
      "Pemindai berkas tidak tersedia; unggahan belum disimpan",
    );
  });
  if (reply.endsWith(" FOUND"))
    throw new BadRequestException("Berkas ditolak oleh pemindai keamanan");
  if (reply !== "stream: OK")
    throw new ServiceUnavailableException(
      "Berkas tidak berhasil dipindai; unggahan belum disimpan",
    );
}
