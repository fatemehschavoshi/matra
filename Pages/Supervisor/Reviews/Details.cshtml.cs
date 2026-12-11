using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Supervisor.Reviews;

public class DetailsModel : PageModel
{
    [BindProperty(SupportsGet = true)]
    public int GrantId { get; set; }

    public void OnGet() { }
}
