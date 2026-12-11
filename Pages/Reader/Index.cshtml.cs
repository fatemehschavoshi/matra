using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Reader;

public class IndexModel : PageModel
{
    [BindProperty(SupportsGet = true)]
    public int ArticleId { get; set; }

    public void OnGet()
    {
        // Authorization will be checked client-side
        // In Phase 3+, this will verify ownership or valid share
    }
}
