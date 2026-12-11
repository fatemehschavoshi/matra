using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Public.Blog;

/// <summary>
/// P-09 — Blog details (Stage 14 §10). The slug is validated SERVER-side
/// against the static public-content contract; an unknown slug goes to
/// the 404 page (spec §10.2 "Unknown Slug → نمایش صفحه 404").
/// </summary>
public class DetailsModel : PageModel
{
    private readonly IWebHostEnvironment _env;

    public DetailsModel(IWebHostEnvironment env)
    {
        _env = env;
    }

    [BindProperty(SupportsGet = true)]
    public string Slug { get; set; } = string.Empty;

    public async Task<IActionResult> OnGetAsync()
    {
        var path = Path.Combine(
            _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"),
            "data", "content", "public-content.json");

        if (!System.IO.File.Exists(path))
        {
            return RedirectToPage("/Errors/NotFound");
        }

        var json = await System.IO.File.ReadAllTextAsync(path);
        using var doc = JsonDocument.Parse(json);

        if (!doc.RootElement.TryGetProperty("blogPosts", out var posts) ||
            posts.ValueKind != JsonValueKind.Array)
        {
            return RedirectToPage("/Errors/NotFound");
        }

        var exists = posts.EnumerateArray().Any(p =>
            p.TryGetProperty("slug", out var s) &&
            string.Equals(s.GetString(), Slug, StringComparison.OrdinalIgnoreCase));

        if (!exists)
        {
            return RedirectToPage("/Errors/NotFound");
        }

        return Page();
    }
}
