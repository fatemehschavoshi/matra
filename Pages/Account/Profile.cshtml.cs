using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Matra.Infrastructure;

namespace Matra.Pages.Account;
public class ProfileModel : PageModel
{
    private readonly IWebHostEnvironment _env;
    public ProfileModel(IWebHostEnvironment env) { _env=env; }
    [BindProperty] public string DisplayName {get;set;} = "";
    [BindProperty] public string CurrentPassword {get;set;} = "";
    [BindProperty] public string NewPassword {get;set;} = "";
    [BindProperty] public string ConfirmPassword {get;set;} = "";
    public string? ErrorMessage {get;set;}
    public string? SuccessMessage {get;set;}
    private string L(string fa,string en) => Request.Cookies["sas_lang"]=="en"?en:fa;
    public IActionResult OnGet() => Page();
    public async Task<IActionResult> OnPostAsync()
    {
        var id=HttpContext.Session.GetString("UserId");
        if(string.IsNullOrWhiteSpace(id)) return RedirectToPage("/Account/Login");
        var name=(DisplayName ?? "").Trim();
        if(name.Length<1 || name.Length>100) {ErrorMessage=L("نام نمایشی باید بین ۱ تا ۱۰۰ کاراکتر باشد.","Display name must be 1–100 characters.");return Page();}
        var updated=await DemoAccounts.ChangeAsync(_env,id,(a,_)=>a.isActive?a with {displayName=name}:null);
        if(updated is null) {ErrorMessage=L("حساب در دسترس نیست.","Account is unavailable.");return Page();}
        HttpContext.Session.SetString("DisplayName",updated.displayName);
        SuccessMessage=L("تغییرات ذخیره شد.","Changes saved."); return Page();
    }
    public async Task<IActionResult> OnPostPasswordAsync()
    {
        var id=HttpContext.Session.GetString("UserId");
        if(string.IsNullOrWhiteSpace(id)) return RedirectToPage("/Account/Login");
        if(string.IsNullOrEmpty(NewPassword) || NewPassword.Length<8 || NewPassword.Length>128 || NewPassword!=ConfirmPassword) {ErrorMessage=L("گذرواژه جدید باید ۸ تا ۱۲۸ کاراکتر و با تکرار آن یکسان باشد.","Use an 8–128 character password and matching confirmation.");return Page();}
        var updated=await DemoAccounts.ChangeAsync(_env,id,(a,_)=>a.isActive && DemoAccounts.Verify(a,CurrentPassword)?a with {passwordHash=DemoAccounts.Hash(NewPassword)}:null);
        if(updated is null) {ErrorMessage=L("گذرواژه فعلی صحیح نیست.","Current password is incorrect.");return Page();}
        SuccessMessage=L("گذرواژه با موفقیت تغییر کرد.","Password changed successfully.");return Page();
    }
}
