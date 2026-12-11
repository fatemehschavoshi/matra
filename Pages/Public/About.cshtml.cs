using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Public;

/// <summary>
/// Code-behind for /about (P-02, Stage 14 §3).
/// Static public page — no handler logic; data comes from i18n + mock JSON.
/// </summary>
public class AboutModel : PageModel
{
    public void OnGet() { }
}
