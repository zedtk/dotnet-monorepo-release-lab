using Project1;

namespace Project5;

/// <summary>
/// Salutes through <see cref="Greeter"/>. Placeholder code for release-pipeline tests.
/// </summary>
public class Salute
{
    private readonly Greeter _greeter = new();

    /// <summary>
    /// Returns a salute for the given name.
    /// </summary>
    /// <param name="name">The name to salute.</param>
    /// <returns>The salute.</returns>
    public string For(string name) => $"{_greeter.Greet(name)}!";
}
