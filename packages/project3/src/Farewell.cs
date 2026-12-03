using Project2;

namespace Project3;

/// <summary>
/// Builds farewell messages on top of <see cref="Welcome"/>. Placeholder code for release-pipeline tests.
/// </summary>
public class Farewell
{
    private readonly Welcome _welcome = new();

    /// <summary>
    /// Returns the welcome message followed by a goodbye.
    /// </summary>
    /// <param name="name">The name to welcome and say goodbye to.</param>
    /// <returns>The welcome message, followed by a goodbye sentence.</returns>
    public string Message(string name) => $"{_welcome.Message(name)} Goodbye.";
}
