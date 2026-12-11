using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Account;

public class LoginModel : PageModel
{
    private readonly IWebHostEnvironment _env;

    public LoginModel(IWebHostEnvironment env)
    {
        _env = env;
    }

    // Issue 3: the access filter forwards ?returnUrl=… on 401; OnPost must
    // send the user back there (local URLs only — no open redirects).
    [BindProperty(SupportsGet = true)]
    public string? ReturnUrl { get; set; }

    [BindProperty]
    public string Email { get; set; } = string.Empty;

    [BindProperty]
    public string Password { get; set; } = string.Empty;

    public string? ErrorMessage { get; set; }

    /// <summary>
    /// BUG-04: the fixed demo password for the SEEDED dataset accounts
    /// (they carry no passwordHash). Documented in the README demo table.
    /// </summary>
    private const string SeedDemoPassword = "matra1405";

    // Bilingual server messages (cookie sas_lang drives the language).
    private string L(string fa, string en)
    {
        // sas_lang cookie is kept in sync by i18n.js (raw 'fa'/'en') and now
        // never collides with the ASP.NET culture cookie (.AspNetCore.Culture).
        var lang = HttpContext.Request.Cookies["sas_lang"];
        if (string.IsNullOrEmpty(lang)) lang = "fa";
        return lang == "en" ? en : fa;
    }

    public IActionResult OnGet()
    {
        // If already logged in, redirect
        var existingUser = HttpContext.Session.GetString("UserId");
        if (!string.IsNullOrEmpty(existingUser))
        {
            var role = HttpContext.Session.GetString("UserRole");
            if (role == "Administrator")
            {
                return RedirectToPage("/Admin/Dashboard/Index");
            }
            return RedirectToPage("/Researcher/Dashboard/Index");
        }
        return Page();
    }

    // FR-02: explicit demo account selection, not production authentication.
    public async Task<IActionResult> OnPostDemoAsync(string demo)
    {
        var email = demo switch { "student" => "student@matra.ir", "student2" => "student2@matra.ir", "supervisor" => "supervisor@matra.ir", "admin" => "admin@matra.ir", _ => null };
        if (email is null) return BadRequest();
        var user = (await Matra.Infrastructure.DemoAccounts.AllAsync(_env)).FirstOrDefault(a => string.Equals(a.email, email, StringComparison.OrdinalIgnoreCase));
        if (user is null || !user.isActive) return RedirectToPage("/Errors/InactiveAccount");
        var role = Matra.Infrastructure.DemoAccounts.Role(user);
        if ((demo == "admin" && role != "Administrator") || (demo == "supervisor" && role != "Supervisor") || ((demo == "student" || demo == "student2") && role != "Student")) return RedirectToPage("/Errors/Forbidden");
        HttpContext.Session.Clear();
        HttpContext.Session.SetString("UserId", user.id);
        HttpContext.Session.SetString("UserRole", role);
        HttpContext.Session.SetString("DisplayName", user.displayName);
        return RedirectToPage(role == "Administrator" ? "/Admin/Dashboard/Index" : "/Researcher/Dashboard/Index");
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (string.IsNullOrWhiteSpace(Email) || string.IsNullOrEmpty(Password)) {
            ErrorMessage = L("ایمیل و گذرواژه را وارد کنید.", "Enter your email and password."); return Page();
        }
        var user = (await Matra.Infrastructure.DemoAccounts.AllAsync(_env)).FirstOrDefault(a => string.Equals(a.email,Email.Trim(),StringComparison.OrdinalIgnoreCase));
        if (user is null || !Matra.Infrastructure.DemoAccounts.Verify(user,Password)) {
            ErrorMessage = L("ایمیل یا گذرواژه واردشده صحیح نیست.","The email or password you entered is incorrect."); return Page();
        }
        if (!user.isActive) { HttpContext.Session.Clear(); return RedirectToPage("/Errors/InactiveAccount"); }
        var role = Matra.Infrastructure.DemoAccounts.Role(user);
        HttpContext.Session.Clear();
        HttpContext.Session.SetString("UserId",user.id);
        HttpContext.Session.SetString("UserRole",role);
        HttpContext.Session.SetString("DisplayName",user.displayName);
        if (!string.IsNullOrWhiteSpace(ReturnUrl) && Url.IsLocalUrl(ReturnUrl)) {
            var local=ReturnUrl.ToLowerInvariant();
            if ((!local.StartsWith("/admin") || role=="Administrator") && (!local.StartsWith("/supervisor") || role=="Supervisor") && (!(local.StartsWith("/researcher") || local.StartsWith("/reader")) || role!="Administrator")) return LocalRedirect(ReturnUrl);
        }
        return role == "Administrator" ? RedirectToPage("/Admin/Dashboard/Index") : RedirectToPage("/Researcher/Dashboard/Index");
    }
}
