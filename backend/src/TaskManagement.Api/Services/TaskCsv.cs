using System.Globalization;
using System.Text;
using CsvHelper;

namespace TaskManagement.Api.Services;

/// <summary>One task as it appears in a CSV file.</summary>
public record TaskCsvRow(
    string Title,
    string Description,
    string Priority,
    string Status,
    string DueDate,
    string Category,
    string Assignee);

/// <summary>Reads and writes the task CSV format.</summary>
public static class TaskCsv
{
    public const int MaxRows = 500;
    public const string DateFormat = "yyyy-MM-dd";

    /// <summary>A row with nothing in any task column.</summary>
    public static readonly TaskCsvRow Blank = new("", "", "", "", "", "", "");

    private static readonly string[] Columns =
        ["Title", "Description", "Priority", "Status", "DueDate", "Category", "Assignee"];

    // A spreadsheet would run a cell starting with one of these as a formula.
    private const string FormulaStarts = "=+-@\t\r";

    public static async Task<byte[]> WriteAsync(IEnumerable<TaskCsvRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);

        await using var text = new StringWriter(CultureInfo.InvariantCulture);
        await using (var csv = new CsvWriter(text, CultureInfo.InvariantCulture))
        {
            foreach (var column in Columns)
            {
                csv.WriteField(column);
            }

            await csv.NextRecordAsync();
            foreach (var row in rows)
            {
                foreach (var value in new[] { row.Title, row.Description, row.Priority, row.Status, row.DueDate, row.Category, row.Assignee })
                {
                    csv.WriteField(Protect(value));
                }

                await csv.NextRecordAsync();
            }
        }

        // The byte order mark makes Excel read the file as UTF-8.
        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(text.ToString())];
    }

    /// <summary>Reads the data rows. A missing optional column counts as empty.</summary>
    /// <exception cref="Exceptions.BadRequestException">The file is not a usable task CSV.</exception>
    public static async Task<IReadOnlyList<TaskCsvRow>> ReadAsync(Stream stream, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stream);

        using var reader = new StreamReader(stream);
        using var csv = new CsvReader(reader, CultureInfo.InvariantCulture);
        var rows = new List<TaskCsvRow>();

        try
        {
            var columns = await ReadColumnsAsync(csv);

            // GetField, unlike TryGetField, reports broken quoting.
            string Field(string name) =>
                columns.TryGetValue(name, out var index) && index < csv.Parser.Count
                    ? Restore(csv.GetField(index) ?? "").Trim()
                    : "";

            var tasks = 0;
            while (await csv.ReadAsync())
            {
                cancellationToken.ThrowIfCancellationRequested();

                // A quote that never closes hides every line after it, so unused columns are read too.
                for (var index = 0; index < csv.Parser.Count; index++)
                {
                    _ = csv.GetField(index);
                }

                // The parser skips blank lines; a placeholder for each keeps the row numbers right.
                while (rows.Count < csv.Parser.Row - 2)
                {
                    rows.Add(Blank);
                }

                var row = new TaskCsvRow(
                    Field("Title"), Field("Description"), Field("Priority"), Field("Status"),
                    Field("DueDate"), Field("Category"), Field("Assignee"));

                // Spreadsheets leave rows of bare commas behind. They stay listed, so row numbers still match.
                if (row != Blank)
                {
                    tasks++;
                }

                if (tasks > MaxRows)
                {
                    throw new Exceptions.BadRequestException($"A file can hold at most {MaxRows} tasks.");
                }

                rows.Add(row);
            }
        }
        catch (CsvHelperException)
        {
            throw new Exceptions.BadRequestException("The file is not valid CSV.");
        }

        return rows;
    }

    /// <summary>Where each named column is, ignoring case and surrounding spaces.</summary>
    private static async Task<Dictionary<string, int>> ReadColumnsAsync(CsvReader csv)
    {
        var columns = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        if (await csv.ReadAsync() && csv.ReadHeader())
        {
            var header = csv.HeaderRecord ?? [];
            for (var index = 0; index < header.Length; index++)
            {
                columns.TryAdd(header[index].Trim(), index);
            }
        }

        return columns.ContainsKey("Title")
            ? columns
            : throw new Exceptions.BadRequestException("The file needs a header row with a Title column.");
    }

    // Apostrophes are looked past, so that text which already has one reads back unchanged.
    private static bool LooksLikeFormula(string value)
    {
        var rest = value.AsSpan().TrimStart('\'');
        return rest.Length > 0 && FormulaStarts.Contains(rest[0]);
    }

    private static string Protect(string value) => LooksLikeFormula(value) ? $"'{value}" : value;

    private static string Restore(string value) =>
        value.StartsWith('\'') && LooksLikeFormula(value) ? value[1..] : value;
}
