using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Matra.Pages.Account;

/// <summary>
/// FR-01 — real (mock-persisted) registration.
/// Validations per spec §5.2: displayName, email (unique against BOTH
/// dataset.json and registered-users.json), password ≥ 8 chars + confirm.
/// A successful registration creates a Student account (NEVER Supervisor or
/// Administrator — public sign-up only creates Student) in
/// App_Data/registered-users.json, appends the next "u-NN" id, and the
/// user is NOT auto-signed-in (spec §5.6: redirect to P-10 with a success
/// message).
/// </summary>
public class RegisterModel : PageModel
{
    private readonly IWebHostEnvironment _env;

    public RegisterModel(IWebHostEnvironment env)
    {
        _env = env;
    }

    [BindProperty]
    public string DisplayName { get; set; } = string.Empty;

    [BindProperty]
    public string Email { get; set; } = string.Empty;

    [BindProperty]
    public string Password { get; set; } = string.Empty;

    [BindProperty]
    public string ConfirmPassword { get; set; } = string.Empty;

    public string? ErrorMessage { get; set; }

    private string L(string fa, string en)
    {
        var lang = HttpContext.Request.Cookies["sas_lang"];
        return lang == "en" ? en : fa;
    }

    // Registered users (with password hashes) live OUTSIDE
    // wwwroot — everything under wwwroot is directly downloadable. App_Data
    // is never served by the static-files middleware.
    private string RegisteredPath => Path.Combine(
        _env.ContentRootPath, "App_Data", "registered-users.json");

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        WriteIndented = true,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    public record RegisteredUser(
        string id, string email, string displayName, bool isActive,
        string[] roles, string createdAt, string? updatedAt, string? passwordHash);

    private async Task<List<RegisteredUser>> LoadRegisteredAsync()
    {
        if (!System.IO.File.Exists(RegisteredPath)) return new List<RegisteredUser>();
        var json = await System.IO.File.ReadAllTextAsync(RegisteredPath);
        return JsonSerializer.Deserialize<List<RegisteredUser>>(json) ?? throw new InvalidDataException("Invalid demo account file.");
    }

    private async Task<bool> EmailExistsAsync(string email)
    {
        return (await Matra.Infrastructure.DemoAccounts.AllAsync(_env)).Any(u => string.Equals(u.email, email, StringComparison.OrdinalIgnoreCase));
    }

    public void OnGet() { }

    private static SemaphoreSlim RegistrationGate => Matra.Infrastructure.DemoAccounts.Gate;
    public async Task<IActionResult> OnPostAsync()
    {
        await RegistrationGate.WaitAsync();
        try { return await RegisterCoreAsync(); } finally { RegistrationGate.Release(); }
    }
    private async Task<IActionResult> RegisterCoreAsync()
    {
        DisplayName = (DisplayName ?? "").Trim(); Email = (Email ?? "").Trim();
        // ---- field-level validation (spec §5.2) ----
        if (string.IsNullOrWhiteSpace(DisplayName) || string.IsNullOrWhiteSpace(Email) || string.IsNullOrWhiteSpace(Password))
        {
            ErrorMessage = L("همه فیلدها الزامی هستند.", "All fields are required.");
            return Page();
        }
        if (!System.Text.RegularExpressions.Regex.IsMatch(DisplayName, "^[A-Za-z][A-Za-z .\'-]{0,99}$"))
        {
            ErrorMessage = L("نام انگلیسی را با حروف لاتین وارد کنید.", "Enter your name using English letters.");
            return Page();
        }
        if (DisplayName.Length > 100)
        {
            ErrorMessage = L("نام نمایشی حداکثر ۱۰۰ کاراکتر است.", "Display name is limited to 100 characters.");
            return Page();
        }
        if (Email.Length > 256 || !System.Net.Mail.MailAddress.TryCreate(Email, out var parsedEmail) || !string.Equals(parsedEmail.Address, Email, StringComparison.OrdinalIgnoreCase))
        {
            ErrorMessage = L("قالب ایمیل معتبر نیست.", "The email address is not valid.");
            return Page();
        }
        if (Password.Length < 8 || Password.Length > 128)
        {
            ErrorMessage = L("گذرواژه باید حداقل ۸ کاراکتر باشد.", "Password must be at least 8 characters.");
            return Page();
        }
        if (Password != ConfirmPassword)
        {
            ErrorMessage = L("تکرار گذرواژه با گذرواژه یکسان نیست.", "The password confirmation does not match.");
            return Page();
        }
        if (await EmailExistsAsync(Email))
        {
            ErrorMessage = L("این ایمیل قبلاً ثبت شده است.", "This email is already registered.");
            return Page();
        }

        // ---- create the Student account (spec §5.7: roles = ["Student"]) ----
        var registered = await LoadRegisteredAsync();
        // The next "u-NN" id must consider ALL existing users —
        // the seeded dataset (u-01..u-15) AND every registered user — not the
        // registered file alone (that produced duplicate ids like a second
        // "u-08" which then collided in share/grant pickers).
        var dsPath = Path.Combine(_env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"), "data", "dataset.json");
        var usedIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (System.IO.File.Exists(dsPath))
        {
            try
            {
                using var doc = JsonDocument.Parse(await System.IO.File.ReadAllTextAsync(dsPath));
                if (doc.RootElement.TryGetProperty("users", out var users))
                {
                    foreach (var u in users.EnumerateArray())
                    {
                        if (u.TryGetProperty("id", out var idProp) && idProp.ValueKind == JsonValueKind.String)
                        {
                            usedIds.Add(idProp.GetString() ?? "");
                        }
                    }
                }
            }
            catch (JsonException) { /* unreadable seed → registered file decides */ }
        }
        registered.ForEach(u => usedIds.Add(u.id ?? ""));
        // next free number after the highest used "u-NN"
        var maxNum = usedIds
            .Select(id => int.TryParse(id.Split('-').LastOrDefault(), out var n) ? n : 0)
            .DefaultIfEmpty(0)
            .Max();
        string newId;
        do
        {
            maxNum++;
            newId = $"u-{maxNum:00}";
        } while (usedIds.Contains(newId));
        var passwordHash = Matra.Infrastructure.DemoAccounts.Hash(Password);
        var user = new RegisteredUser(
            id: newId,
            email: Email.Trim(),
            displayName: DisplayName.Trim(),
            isActive: true,
            roles: new[] { "Student" },
            createdAt: DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
            updatedAt: null,
            passwordHash: passwordHash);

        registered.Add(user);
        Directory.CreateDirectory(Path.GetDirectoryName(RegisteredPath)!);
        var temporaryPath = RegisteredPath + ".tmp";
        await System.IO.File.WriteAllTextAsync(temporaryPath, JsonSerializer.Serialize(registered, JsonOpts));
        System.IO.File.Move(temporaryPath, RegisteredPath, true);

        // spec §5.6: NOT auto-signed-in → P-10 with the success message
        TempData["Success"] = L(
            "حساب کاربری شما با موفقیت ایجاد شد. اکنون می‌توانید وارد سامانه شوید.",
            "Your account was created successfully. You can now sign in.");
        return RedirectToPage("/Account/Login");
    }
}
