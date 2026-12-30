import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { AppError } from "@/lib/errors";

const gunzipAsync = promisify(gunzip);

/**
 * Undoes compressCsvFile(). Other files are returned as they are. Returns null when the content is
 * larger than maxBytes; decompression stops there, so a small file cannot expand without limit.
 */
export async function expandCsvFile(file: File, maxBytes: number): Promise<File | null> {
  if (!file.name.toLowerCase().endsWith(".gz")) return file;
  try {
    const content = await gunzipAsync(Buffer.from(await file.arrayBuffer()), { maxOutputLength: maxBytes });
    return new File([new Uint8Array(content)], file.name.slice(0, -3), { type: "text/csv" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") return null;
    throw new AppError("VALIDATION_ERROR", "The file could not be read. Try uploading it again.", { field: "file" });
  }
}
