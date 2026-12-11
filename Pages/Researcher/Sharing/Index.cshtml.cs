using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Researcher.Sharing;

public class IndexModel : PageModel
{
    [BindProperty(SupportsGet = true)]
    public int? ArticleId { get; set; }

    public void OnGet() { }
}
