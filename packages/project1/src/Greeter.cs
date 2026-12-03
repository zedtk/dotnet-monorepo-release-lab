namespace Project1;

/// <summary>
/// Builds greeting messages. Placeholder code for release-pipeline tests.
/// </summary>
public class Greeter
{
    /// <summary>
    /// Returns a greeting for the given name.
    /// </summary>
    /// <param name="name">The name to greet.</param>
    /// <returns>The greeting, for example "Hello, Lab!".</returns>
    public string Greet(string name) => $"Hello, {name}!";

    /// <summary>
    /// Returns the greeting in upper case.
    /// </summary>
    /// <param name="name">The name to greet.</param>
    /// <returns>The greeting in upper case, for example "HELLO, LAB!".</returns>
    public string Shout(string name) => Greet(name).ToUpperInvariant();
}
