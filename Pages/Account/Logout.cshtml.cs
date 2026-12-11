using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Account;

public class LogoutModel : PageModel
{
    // Issue 7: logout is a STATE-CHANGING operation and must never run on
    // GET (Stage 12: "عملیات تغییردهنده نباید GET باشد"). GET now simply
    // redirects to the dashboard (still logged in); only POST clears the
    // session. All UI entry points use a form/POST.
    public IActionResult OnGet()
    {
        return RedirectToPage("/Index");
    }

    public IActionResult OnPost()
    {
        HttpContext.Session.Clear();
        Response.Headers["Cache-Control"] = "no-store";
        Response.Cookies.Delete(".AspNetCore.Session");
        return RedirectToPage("/Account/Login");
    }
}
