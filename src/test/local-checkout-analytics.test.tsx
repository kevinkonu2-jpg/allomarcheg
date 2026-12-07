import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalCheckout } from "@/components/LocalCheckout";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  pay: vi.fn(),
  track: vi.fn(),
  onOpenChange: vi.fn(),
  onPaid: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (serverFn: unknown) => serverFn }));
vi.mock("@/lib/checkout.functions", () => ({ submitLocalOrder: mocks.create, confirmLocalPayment: mocks.pay }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const pendingOrder = { id: "11111111-0000-4000-8000-000000000001", total: 2500 };

function renderPendingCheckout() {
  return render(<LocalCheckout open onOpenChange={mocks.onOpenChange} city="Lomé" total={2500} entryPoint="pending_order" pendingOrder={pendingOrder} onPaid={mocks.onPaid} />);
}

describe("Local checkout conversion analytics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pay.mockResolvedValue({ orderId: pendingOrder.id, paymentStatus: "paid" });
    window.__lovableEvents = { track: mocks.track };
  });

  afterEach(() => {
    cleanup();
    delete window.__lovableEvents;
  });

  it("tracks successful provider, account and confirmed-order steps without an abandonment", async () => {
    renderPendingCheckout();

    fireEvent.click(screen.getByRole("radio", { name: /T-Money/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(mocks.track).toHaveBeenCalledWith("project.local_checkout_step_completed", { entry_point: "pending_order", step: "provider", provider: "tmoney" });

    fireEvent.change(screen.getByLabelText(/Numéro du compte/), { target: { value: "+228 90 00 00 00" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await screen.findByRole("button", { name: "J’ai confirmé — simulation" });
    expect(mocks.track).toHaveBeenCalledWith("project.local_checkout_step_completed", { entry_point: "pending_order", step: "account", provider: "tmoney" });

    fireEvent.click(screen.getByRole("button", { name: "J’ai confirmé — simulation" }));
    await waitFor(() => expect(mocks.pay).toHaveBeenCalledTimes(1));
    expect(mocks.track).toHaveBeenCalledWith("project.local_order_confirmed", { entry_point: "pending_order", provider: "tmoney", is_simulated: true });
    expect(mocks.track).not.toHaveBeenCalledWith("project.local_checkout_abandoned", expect.anything());
  });

  it("records closing before order creation as a delivery abandonment", () => {
    render(<LocalCheckout open onOpenChange={mocks.onOpenChange} city="Lomé" total={2500} entryPoint="cart" items={[{ product_id: pendingOrder.id, quantity: 1 }]} onPaid={mocks.onPaid} />);

    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));

    expect(mocks.track).toHaveBeenCalledWith("project.local_checkout_abandoned", { entry_point: "cart", step: "delivery", order_created: false });
  });

  it("distinguishes an abandoned pending order from a pre-order abandonment", () => {
    renderPendingCheckout();

    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));

    expect(mocks.track).toHaveBeenCalledWith("project.local_checkout_abandoned", { entry_point: "pending_order", step: "provider", order_created: true });
  });
});
