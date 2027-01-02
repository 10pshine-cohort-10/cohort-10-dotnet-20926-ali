using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Data;
using TaskManagement.Api.Entities;

namespace TaskManagement.Api.Auth;

/// <summary>A token keeps the role it was issued with, so it is refused once the stored role differs.</summary>
public static class CurrentRole
{
    public static async Task CheckAsync(TokenValidatedContext context)
    {
        ArgumentNullException.ThrowIfNull(context);

        var principal = context.Principal!;
        var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
        var id = int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var value) ? value : 0;
        var role = await db.Users
            .Where(u => u.Id == id)
            .Select(u => (UserRole?)u.Role)
            .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

        if (role is null || !principal.IsInRole(role.Value.ToString()))
        {
            context.Fail("The account changed after this token was issued.");
        }
    }
}
