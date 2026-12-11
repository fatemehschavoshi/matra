using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Rendering;
using Microsoft.AspNetCore.Mvc.ViewFeatures;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace Matra.Infrastructure;

// Shared UI resources: same keys as the browser dictionary. No user content is translated.
public static class UiText
{
    private static readonly Lazy<Dictionary<string, Dictionary<string,string>>> Dictionary = new(() =>
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Matra.UiTranslations")
            ?? throw new InvalidOperationException("UI translation resource missing.");
        return JsonSerializer.Deserialize<Dictionary<string, Dictionary<string,string>>>(stream)
            ?? throw new InvalidOperationException("Invalid UI translation resource.");
    });
    public static string? Find(HttpContext? context, string key)
    {
        var lang = context?.Request.Cookies["sas_lang"] == "en" ? "en" : "fa";
        return Dictionary.Value.TryGetValue(lang, out var values) && values.TryGetValue(key, out var text) ? text : null;
    }
}

[HtmlTargetElement("*", Attributes = "data-i18n")]
[HtmlTargetElement("*", Attributes = "data-i18n-attrs")]
public sealed class UiTranslationTagHelper : TagHelper
{
    [HtmlAttributeNotBound, ViewContext] public ViewContext ViewContext { get; set; } = null!;
    public override async Task ProcessAsync(TagHelperContext context, TagHelperOutput output)
    {
        var http = ViewContext.HttpContext;
        var key = context.AllAttributes.TryGetAttribute("data-i18n", out var keyAttribute) ? keyAttribute?.Value?.ToString() : null;
        var attributes = context.AllAttributes.TryGetAttribute("data-i18n-attrs", out var attrsAttribute) ? attrsAttribute?.Value?.ToString() : null;
        if (key is not null)
        {
            output.Attributes.SetAttribute("data-i18n", key);
            var value = UiText.Find(http, key);
            if (value is not null)
            {
                if (output.TagName is "input") output.Attributes.SetAttribute("placeholder", value);
                else if (output.TagName is not ("textarea" or "script" or "style"))
                {
                    var child = await output.GetChildContentAsync();
                    // Preserve icons, controls and nested localized nodes; plain text is HTML-encoded.
                    if (!child.GetContent().Contains('<')) output.Content.SetContent(value);
                }
            }
        }
        if (attributes is not null)
        {
            output.Attributes.SetAttribute("data-i18n-attrs", attributes);
            foreach (var entry in attributes.Split(';'))
            {
                var pair = entry.Split('=', 2);
                if (pair.Length != 2) continue;
                var name = pair[0].Trim();
                if (name is not ("title" or "aria-label" or "placeholder" or "alt")) continue;
                var value = UiText.Find(http, pair[1].Trim());
                if (value is not null) output.Attributes.SetAttribute(name, value);
            }
        }
    }
}
