using System.Text.Json;
using System.Security.Cryptography;
using System.Text;

namespace Matra.Infrastructure;

// FR-01..05: local demonstration identity adapter. The scientific data remains Mock JSON.
// This is NOT a production identity store; overrides keep demo login and admin flows consistent.
public static class DemoAccounts
{
    public record Account(string id, string email, string displayName, bool isActive, string[] roles,
        string createdAt, string? updatedAt, string? passwordHash = null);
    internal static readonly SemaphoreSlim Gate = new(1,1);
    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };
    private static string Overrides(IWebHostEnvironment env) => Path.Combine(env.ContentRootPath,"App_Data","demo-account-overrides.json");
    private static string Registered(IWebHostEnvironment env) => Path.Combine(env.ContentRootPath,"App_Data","registered-users.json");
    public static string Role(Account a) => a.roles.Contains("Administrator") ? "Administrator" : a.roles.Contains("Supervisor") ? "Supervisor" : "Student";
    // FR-01/03: salted password derivation for local demonstration records; not production auth.
    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, 210000, HashAlgorithmName.SHA256, 32);
        return "pbkdf2$" + Convert.ToBase64String(salt) + "$" + Convert.ToBase64String(hash);
    }
    public static bool Verify(Account a, string password)
    {
        if (a.passwordHash is null) return password == "matra1405";
        try
        {
            if (a.passwordHash.StartsWith("pbkdf2$", StringComparison.Ordinal))
            {
                var parts = a.passwordHash.Split('$');
                if (parts.Length != 3) return false;
                var expected = Convert.FromBase64String(parts[2]);
                return CryptographicOperations.FixedTimeEquals(expected, Rfc2898DeriveBytes.Pbkdf2(password, Convert.FromBase64String(parts[1]), 210000, HashAlgorithmName.SHA256, 32));
            }
            // Compatibility with previous local demo records.
            return CryptographicOperations.FixedTimeEquals(Convert.FromHexString(a.passwordHash), SHA256.HashData(Encoding.UTF8.GetBytes(password)));
        }
        catch (FormatException) { return false; }
    }
    private static async Task<List<Account>> ReadList(string path)
    {
        if(!File.Exists(path)) return new();
        return JsonSerializer.Deserialize<List<Account>>(await File.ReadAllTextAsync(path),Options) ?? new();
    }
    public static async Task<List<Account>> AllAsync(IWebHostEnvironment env)
    {
        var path = Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath,"wwwroot"),"data","dataset.json");
        using var doc = JsonDocument.Parse(await File.ReadAllTextAsync(path));
        var all = doc.RootElement.GetProperty("users").Deserialize<List<Account>>(Options) ?? new();
        all.AddRange(await ReadList(Registered(env)));
        var byId = all.GroupBy(a=>a.id,StringComparer.Ordinal).ToDictionary(g=>g.Key,g=>g.First(),StringComparer.Ordinal);
        foreach(var a in await ReadList(Overrides(env))) if(byId.ContainsKey(a.id)) byId[a.id]=a;
        return byId.Values.ToList();
    }
    public static async Task<Account?> FindAsync(IWebHostEnvironment env,string id) => (await AllAsync(env)).FirstOrDefault(a=>a.id==id);
    public static object Public(Account a) => new { a.id,a.email,a.displayName,a.isActive,a.roles,a.createdAt,a.updatedAt };
    public static async Task<Account?> ChangeAsync(IWebHostEnvironment env,string id,Func<Account,List<Account>,Account?> change)
    {
        await Gate.WaitAsync();
        try {
            var all = await AllAsync(env); var current = all.FirstOrDefault(a=>a.id==id);
            if(current is null) return null;
            var updated = change(current,all);
            if(updated is null) return null;
            updated=updated with {updatedAt=DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")};
            var records=await ReadList(Overrides(env)); records.RemoveAll(a=>a.id==id); records.Add(updated);
            var path=Overrides(env); Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temp=path+".tmp"; await File.WriteAllTextAsync(temp,JsonSerializer.Serialize(records,Options)); File.Move(temp,path,true);
            return updated;
        } finally { Gate.Release(); }
    }
}
