// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { HomeActionButton } from "./home-action-button";

afterEach(cleanup);

describe("HomeActionButton", () => {
  it("keeps the accessible name as just the label when a badge is shown", () => {
    render(<HomeActionButton href="/main-management/waiting-for-me" label="Waiting for Me" icon={Inbox} badge={6} />);

    // getByRole's name match uses the same accessible-name computation
    // Playwright's getByRole does -- this is the exact check that found
    // the bug: without aria-hiding the badge, the link's name becomes
    // "6 Waiting for Me" and this lookup fails.
    const link = screen.getByRole("link", { name: "Waiting for Me" });
    expect(link).toBeTruthy();
  });

  it("exposes the badge count as the link's accessible description, not its name", () => {
    render(<HomeActionButton href="/main-management/waiting-for-me" label="Waiting for Me" icon={Inbox} badge={6} />);

    const link = screen.getByRole("link", { name: "Waiting for Me" });
    const describedById = link.getAttribute("aria-describedby");
    expect(describedById).toBeTruthy();

    const description = document.getElementById(describedById!);
    expect(description?.textContent).toBe("6 pending");
  });

  it("has no aria-describedby and renders the plain label when there is no badge", () => {
    render(<HomeActionButton href="/sales/new" label="New Sale" icon={Inbox} />);

    const link = screen.getByRole("link", { name: "New Sale" });
    expect(link.getAttribute("aria-describedby")).toBeNull();
  });

  it("treats a zero badge the same as no badge at all", () => {
    render(<HomeActionButton href="/production/attendance" label="Today's Workers" icon={Inbox} badge={0} />);

    const link = screen.getByRole("link", { name: "Today's Workers" });
    expect(link.getAttribute("aria-describedby")).toBeNull();
  });
});
