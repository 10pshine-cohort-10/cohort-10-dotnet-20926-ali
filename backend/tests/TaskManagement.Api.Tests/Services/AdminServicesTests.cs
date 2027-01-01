using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using TaskManagement.Api.Data;
using TaskManagement.Api.Dtos;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Services;
using TaskManagement.Api.Tests.Infrastructure;

namespace TaskManagement.Api.Tests.Services;

public sealed class AdminServicesTests : IDisposable
{
    private readonly TestDatabase _database = new();
    private readonly AppDbContext _db;

    public AdminServicesTests()
    {
        _db = _database.CreateContext();
        _db.Users.Add(new User { Id = 1, FullName = "Admin", Email = "admin@example.com", PasswordHash = "x", Role = UserRole.Admin });
        _db.Users.Add(new User { Id = 2, FullName = "Sam", Email = "sam@example.com", PasswordHash = "x" });
        _db.SaveChanges();
    }

    private UserService Users() => new(_db, NullLogger<UserService>.Instance);

    private CategoryService Categories() => new(_db, NullLogger<CategoryService>.Instance);

    private AdminSeeder Seeder(string email, string password, AppDbContext? db = null) => new(
        db ?? _db,
        new PasswordHasher<User>(),
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Admin:Email"] = email, ["Admin:Password"] = password })
            .Build(),
        NullLogger<AdminSeeder>.Instance);

    [Theory]
    [InlineData(1, true, 1)]
    [InlineData(2, false, 1)]
    [InlineData(2, true, 1)] // A token that still says admin after the role was taken away.
    public async Task ChangeRole_IsRefused(int callerId, bool isAdmin, int targetId)
    {
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            Users().ChangeRoleAsync(new Caller(callerId, isAdmin), targetId, UserRole.User));
    }

    [Fact]
    public async Task ChangeRole_UpdatesAnotherUser()
    {
        var user = await Users().ChangeRoleAsync(new Caller(1, true), 2, UserRole.Admin);

        Assert.Equal(UserRole.Admin, user.Role);
        await Assert.ThrowsAsync<NotFoundException>(() => Users().ChangeRoleAsync(new Caller(1, true), 99, UserRole.User));
    }

    [Fact]
    public async Task DeletingACategory_LeavesItsTasksWithoutOne()
    {
        _db.Tasks.Add(new TaskItem { Title = "Task", CreatedById = 2, CategoryId = 1 });
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        await Categories().DeleteAsync(1);

        await using var fresh = _database.CreateContext();
        Assert.Null((await fresh.Tasks.SingleAsync()).CategoryId);
    }

    [Fact]
    public async Task Category_CanKeepItsOwnNameButNotTakeAnother()
    {
        var kept = await Categories().UpdateAsync(1, new CategoryRequest("Work", "Office"));

        Assert.Equal("Office", kept.Description);
        await Assert.ThrowsAsync<ConflictException>(() => Categories().UpdateAsync(1, new CategoryRequest("PERSONAL")));
    }

    /// <summary>Adds the same category just before the service saves, like a second request would.</summary>
    private sealed class CompetingCategory(TestDatabase database) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await using var other = database.CreateContext();
            other.Categories.Add(new Category { Name = "Errands" });
            await other.SaveChangesAsync(cancellationToken);
            return result;
        }
    }

    [Fact]
    public async Task Category_WhenNameIsTakenDuringSave_ThrowsConflict()
    {
        await using var db = _database.CreateContext(new CompetingCategory(_database));
        var service = new CategoryService(db, NullLogger<CategoryService>.Instance);

        await Assert.ThrowsAsync<ConflictException>(() => service.CreateAsync(new CategoryRequest("Errands")));
    }

    [Fact]
    public async Task Seeder_CreatesTheAdminOnce()
    {
        var seeder = Seeder("Boss@Example.com", "Passw0rd!");

        await seeder.SeedAsync();
        await seeder.SeedAsync();

        var boss = await _db.Users.SingleAsync(u => u.Email == "boss@example.com");
        Assert.Equal(UserRole.Admin, boss.Role);
    }

    /// <summary>Adds the same admin just before the seeder saves, like a second instance would.</summary>
    private sealed class CompetingAdmin(TestDatabase database, bool thenFail = false) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await using var other = database.CreateContext();
            other.Users.Add(new User { FullName = "Administrator", Email = "boss@example.com", PasswordHash = "x", Role = UserRole.Admin });
            await other.SaveChangesAsync(cancellationToken);
            return thenFail ? throw new DbUpdateException("Unrelated failure") : result;
        }
    }

    [Fact]
    public async Task Seeder_WhenSavingFailsForAnotherReason_Throws()
    {
        await using var db = _database.CreateContext(new CompetingAdmin(_database, thenFail: true));

        await Assert.ThrowsAsync<DbUpdateException>(() => Seeder("boss@example.com", "Passw0rd!", db).SeedAsync());
    }

    [Fact]
    public async Task Seeder_WhenAnotherInstanceCreatesTheAdmin_CarriesOn()
    {
        await using var db = _database.CreateContext(new CompetingAdmin(_database));

        await Seeder("boss@example.com", "Passw0rd!", db).SeedAsync();

        Assert.Equal(1, await _db.Users.CountAsync(u => u.Email == "boss@example.com"));
    }

    [Theory]
    [InlineData("sam@example.com", "Passw0rd!")]
    [InlineData("new@example.com", "short")]
    public async Task Seeder_DoesNotPromoteOrAcceptWeakPasswords(string email, string password)
    {
        await Seeder(email, password).SeedAsync();

        Assert.Equal(1, await _db.Users.CountAsync(u => u.Role == UserRole.Admin));
    }

    public void Dispose()
    {
        _db.Dispose();
        _database.Dispose();
    }
}
