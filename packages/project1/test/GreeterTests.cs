namespace Project1.Tests;

public class GreeterTests
{
    [Test]
    public async Task Greet_ReturnsGreetingWithName()
    {
        var greeting = new Greeter().Greet("Lab");

        await Assert.That(greeting).IsEqualTo("Hello, Lab!");
    }
}
