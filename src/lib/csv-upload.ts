/**
 * Compresses large CSV files in the browser before upload. CSV text shrinks several times, and the
 * reverse proxy cuts off uploads that take longer than about a minute, so on slow connections a raw
 * file of 10 MB or more would never arrive. The server side is csv-upload.server.ts.
 */
const COMPRESS_FROM_BYTES = 512 * 1024;

export async function compressCsvFile(file: File): Promise<File> {
  if (file.size < COMPRESS_FROM_BYTES || typeof CompressionStream === "undefined") return file;
  const gzip = await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return new File([gzip], `${file.name}.gz`, { type: "application/gzip" });
}
