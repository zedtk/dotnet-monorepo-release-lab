using Project1;
using Project2;

namespace Project4;

/// <summary>
/// Combines <see cref="Greeter"/> and <see cref="Welcome"/>. Placeholder code for release-pipeline tests.
/// </summary>
public class Combined
{
    private readonly Greeter _greeter = new();
    private readonly Welcome _welcome = new();

    /// <summary>
    /// Returns the greeting and the welcome message for the given name.
    /// </summary>
    /// <param name="name">The name to greet and welcome.</param>
    /// <returns>The greeting, then the welcome message.</returns>
    public string Message(string name) => $"{_greeter.Greet(name)} / {_welcome.Message(name)}";
}
