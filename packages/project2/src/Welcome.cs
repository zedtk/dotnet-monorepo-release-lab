using Project1;

namespace Project2;

/// <summary>
/// Builds welcome messages on top of <see cref="Greeter"/>. Placeholder code for release-pipeline tests.
/// </summary>
public class Welcome
{
    private readonly Greeter _greeter = new();

    /// <summary>
    /// Returns a welcome message for the given name.
    /// </summary>
    /// <param name="name">The name to welcome.</param>
    /// <returns>The greeting from <see cref="Greeter"/>, followed by a welcome sentence.</returns>
    public string Message(string name) => $"{_greeter.Greet(name)} Welcome to the release lab.";
}
