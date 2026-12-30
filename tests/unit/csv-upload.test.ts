import { describe, expect, it } from "vitest";
import { compressCsvFile } from "@/lib/csv-upload";
import { expandCsvFile } from "@/lib/csv-upload.server";

const big = "phone,name\n" + "01712345678,রহিমা খাতুন\n".repeat(60_000);
const file = (text: string, name = "contacts.csv") => new File([text], name, { type: "text/csv" });

describe("compressed CSV uploads", () => {
  it("shrinks a large CSV and restores it unchanged", async () => {
    const sent = await compressCsvFile(file(big));
    expect(sent.name).toBe("contacts.csv.gz");
    expect(sent.size).toBeLessThan(new Blob([big]).size / 5);
    const back = await expandCsvFile(sent, 50 * 1024 * 1024);
    expect(back?.name).toBe("contacts.csv");
    expect(await back?.text()).toBe(big);
  });

  it("sends small files as they are", async () => {
    const small = file("phone\n01712345678\n");
    expect(await compressCsvFile(small)).toBe(small);
    expect(await expandCsvFile(small, 100)).toBe(small);
  });

  it("refuses a file that expands beyond the limit", async () => {
    const sent = await compressCsvFile(file(big));
    expect(await expandCsvFile(sent, 1024)).toBeNull();
  });

  it("rejects a damaged compressed file", async () => {
    await expect(expandCsvFile(file("not gzip", "x.csv.gz"), 1024)).rejects.toThrow("could not be read");
  });
});
