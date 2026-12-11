using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Matra.Infrastructure;

namespace Matra.Pages.Admin.Users;
public class IndexModel : PageModel
{
    private readonly IWebHostEnvironment _env;
    public IndexModel(IWebHostEnvironment env) { _env=env; }
    public record StateRequest(string userId,string operation);
    // FR-04, FR-05: synchronize the mock account status/role with Razor demo login.
    public async Task<IActionResult> OnPostStateAsync([FromBody] StateRequest input)
    {
        if(HttpContext.Session.GetString("UserRole")!="Administrator") return new StatusCodeResult(403);
        if(input is null || string.IsNullOrWhiteSpace(input.userId)) return BadRequest();
        var updated=await DemoAccounts.ChangeAsync(_env,input.userId,(a,all)=>{
            if(input.operation=="status") {
                if(a.isActive && a.roles.Contains("Administrator") && all.Count(x=>x.isActive && x.roles.Contains("Administrator"))<=1) return null;
                return a with {isActive=!a.isActive};
            }
            if(input.operation=="supervisor" && a.roles.Contains("Student") && !a.roles.Contains("Administrator"))
                return a with {roles=a.roles.Contains("Supervisor")?new[]{"Student"}:new[]{"Student","Supervisor"}};
            return null;
        });
        return updated is null? BadRequest(): new JsonResult(DemoAccounts.Public(updated));
    }
}
