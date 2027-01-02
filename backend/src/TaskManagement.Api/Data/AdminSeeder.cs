using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Entities;

namespace TaskManagement.Api.Data;

/// <summary>Creates the first admin from the "Admin" configuration section, if one is set.</summary>
public class AdminSeeder(
    AppDbContext db,
    IPasswordHasher<User> passwordHasher,
    IConfiguration configuration,
    ILogger<AdminSeeder> logger)
{
    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        var email = configuration["Admin:Email"]?.Trim().ToLowerInvariant();
        var password = configuration["Admin:Password"];
        if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(password))
        {
            return;
        }

        if (password.Length < 8)
        {
            logger.LogWarning("Admin account not created: Admin:Password needs at least 8 characters");
            return;
        }

        // An existing account is left alone: whoever registered it may not be the operator.
        var existingRole = await db.Users
            .Where(u => u.Email == email)
            .Select(u => (UserRole?)u.Role)
            .FirstOrDefaultAsync(cancellationToken);
        if (existingRole is not null)
        {
            if (existingRole != UserRole.Admin)
            {
                logger.LogWarning("Admin account not created: Admin:Email already belongs to a regular user");
            }

            return;
        }

        var admin = new User { FullName = "Administrator", Email = email, Role = UserRole.Admin };
        admin.PasswordHash = passwordHasher.HashPassword(admin, password);
        db.Users.Add(admin);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsDuplicate(exception))
        {
            // Another instance may have created it since the check; then there is nothing left to do.
            db.ChangeTracker.Clear();
            if (await db.Users.AnyAsync(u => u.Email == email, cancellationToken))
            {
                return;
            }

            throw;
        }

        logger.LogInformation("Created admin account {UserId}", admin.Id);
    }

    /// <summary>Whether the save failed because a unique value is already taken.</summary>
    private static bool IsDuplicate(DbUpdateException exception) => exception.InnerException switch
    {
        SqlException sql => sql.Number is 2601 or 2627,
        // SQLite, which the tests use.
        { } other => other.Message.Contains("UNIQUE constraint failed", StringComparison.Ordinal),
        null => false
    };
}
