<?php

namespace App\Services\Campaign;

use App\Exceptions\AppException;
use App\Support\ErrorCode;
use Generator;

/**
 * Reads a Dynamic SMS CSV row by row, so memory use does not depend on the file size. Delimiter
 * , ; or tab (from the header line), quoted fields with embedded newlines, empty rows skipped and
 * counted. A row with more cells than headers is malformed.
 */
final class DynamicCsvFile
{
    private const MAX_HEADERS = 50;

    /** @var list<string> */
    public readonly array $headers;

    public int $rowCount = 0;

    public int $emptyRows = 0;

    public int $malformedRows = 0;

    private readonly string $delimiter;

    /** @param resource $stream  seekable; closed by the caller */
    public function __construct(private $stream)
    {
        $this->skipBom();
        $start = ftell($stream);
        $firstLine = (string) fgets($stream);
        fseek($stream, $start);
        $counts = [',' => substr_count($firstLine, ','), ';' => substr_count($firstLine, ';'), "\t" => substr_count($firstLine, "\t")];
        arsort($counts);
        $best = (string) array_key_first($counts);
        $this->delimiter = $counts[$best] === 0 ? ',' : $best;

        $head = fgetcsv($stream, null, $this->delimiter, '"', '');
        if ($head === false || $head === [null]) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has no header row.', ['field' => 'file']);
        }
        $headers = array_map(fn ($h) => trim(preg_replace('/\s+/u', ' ', (string) $h) ?? ''), $head);
        while ($headers && end($headers) === '') {
            array_pop($headers); // trailing empty columns (Excel)
        }
        self::assertHeaders($headers);
        $this->headers = array_values($headers);
    }

    /**
     * Rejects binary and non-UTF-8 content. Reads line by line (a line break is never part of a
     * multi-byte character), then rewinds.
     *
     * @param  resource  $stream
     */
    public static function assertUtf8Text($stream): void
    {
        while (($line = fgets($stream)) !== false) {
            if (str_contains($line, "\0")) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'This is not a text CSV file. Save the sheet as "CSV UTF-8" and upload that.', ['field' => 'file']);
            }
            if (! mb_check_encoding($line, 'UTF-8')) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file is not UTF-8. In Excel choose "CSV UTF-8 (Comma delimited)" so Bangla text survives.', ['field' => 'file']);
            }
        }
        rewind($stream);
    }

    /**
     * The data rows, once. The counters are complete when the generator is finished.
     *
     * @param  list<string>|null  $columns  only these columns are read into `cells` (null = all)
     * @return Generator<int, array{line: int, cells: array<string, string>, malformed: bool}>
     */
    public function rows(int $maxRows = PHP_INT_MAX, ?array $columns = null): Generator
    {
        $width = count($this->headers);
        $wanted = $columns === null ? $this->headers : array_intersect($this->headers, $columns); // keeps the column positions
        $line = 1;
        while (($cells = fgetcsv($this->stream, null, $this->delimiter, '"', '')) !== false) {
            $line++;
            if (trim(implode('', $cells)) === '') {
                $this->emptyRows++;

                continue;
            }
            if ($this->rowCount >= $maxRows) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has more than '.number_format($maxRows).' rows. Split it into smaller files.', ['field' => 'file']);
            }
            $this->rowCount++;
            $malformed = count($cells) > $width && trim(implode('', array_slice($cells, $width))) !== '';
            $this->malformedRows += (int) $malformed;
            $assoc = [];
            foreach ($wanted as $i => $h) {
                $assoc[$h] = DynamicSmsService::cleanValue((string) ($cells[$i] ?? ''));
            }
            yield ['line' => $line, 'cells' => $assoc, 'malformed' => $malformed];
        }
    }

    private function skipBom(): void
    {
        if (fread($this->stream, 3) !== "\xEF\xBB\xBF") {
            rewind($this->stream);
        }
    }

    /** @param list<string> $headers */
    private static function assertHeaders(array $headers): void
    {
        if (count($headers) < 1) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has no columns.', ['field' => 'file']);
        }
        if (count($headers) > self::MAX_HEADERS) {
            throw new AppException(ErrorCode::VALIDATION_ERROR, 'The file has more than '.self::MAX_HEADERS.' columns.', ['field' => 'file']);
        }
        $seen = [];
        foreach ($headers as $i => $h) {
            if ($h === '') {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'Column '.($i + 1).' has no header. Give every column a name in the first row.', ['field' => 'file']);
            }
            if (mb_strlen($h) > 64 || preg_match('/[{}]/', $h) || ! preg_match('/^[\p{L}\p{M}\p{N} _.\-\/#()&]+$/u', $h)) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, 'Column header "'.mb_substr($h, 0, 40).'" is not allowed. Use letters, numbers, spaces and - _ . / # ( ) & only (max 64).', ['field' => 'file']);
            }
            $k = mb_strtolower($h);
            if (isset($seen[$k])) {
                throw new AppException(ErrorCode::VALIDATION_ERROR, "Two columns are named \"{$h}\". Column headers must be unique.", ['field' => 'file']);
            }
            $seen[$k] = true;
        }
    }
}
