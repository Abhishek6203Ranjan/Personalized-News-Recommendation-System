import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "./App";
import NewsCard from "./components/NewsCard";

beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn(() =>
        Promise.resolve({
            ok: true,
            json: async () => []
        })
    );
});

afterEach(() => {
    jest.restoreAllMocks();
});

test("renders Newsly brand, guest recommendation banner, and opens Login modal", async () => {
    render(<App />);
    expect(screen.getByText("Newsly")).toBeInTheDocument();
    expect(screen.getByText(/Want Personalized News Recommendations/i)).toBeInTheDocument();

    await waitFor(() => {
        expect(global.fetch).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Login to Newsly")).toBeInTheDocument();
});

test("NewsCard supports keyboard activation and resets image fallback when URL changes", () => {
    const onClick = jest.fn();
    const firstArticle = {
        title: "First Story",
        description: "Desc 1",
        image: "https://example.com/broken.jpg",
        category: "Tech",
        source: "Example",
        date: "Today",
        url: "https://example.com/1"
    };

    const { rerender } = render(<NewsCard news={firstArticle} onClick={onClick} />);
    const img = screen.getByAltText("First Story");
    fireEvent.error(img);
    expect(screen.queryByAltText("First Story")).not.toBeInTheDocument();

    rerender(
        <NewsCard
            news={{
                ...firstArticle,
                title: "Second Story",
                image: "https://example.com/valid.jpg",
                url: "https://example.com/2"
            }}
            onClick={onClick}
        />
    );
    expect(screen.getByAltText("Second Story")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect(onClick).toHaveBeenCalledTimes(1);
});
