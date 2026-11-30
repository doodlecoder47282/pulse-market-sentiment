import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import MethodPage from "@/pages/method";
import { TickerProvider } from "@/components/TickerContext";
import { ThemeProvider } from "@/components/ThemeContext";
import PreMarketGate from "@/components/PreMarketGate";
import ConnectionGate from "@/components/ConnectionGate";
import { useEffect, useState } from "react";
import { forgetLoginLink } from "@shared/loginLinkKeep";
import { toast } from "@/hooks/use-toast";
import { premarketGateEnabled } from "@/lib/prefs";
import { SpeedInsights } from "@vercel/speed-insights/react";

// Set by vite.config.ts: Vercel Speed Insights only on Vercel builds, so other
// hosts never request Vercel's script.
declare const __ON_VERCEL__: boolean;

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/method" component={MethodPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  // No launch splash: the dashboard opens straight away. The pre-market
  // checklist is a personal opt-in (Settings), off by default, and never
  // required to reach the app.
  const [showPremarket, setShowPremarket] = useState(premarketGateEnabled);

  // A page that loads with a sign-in result has used its login link, whatever the result: the server consumes
  // the link's state on every callback. Forget the kept link during the first render, before Settings can
  // read it back and show a dead link as usable (shared/loginLinkKeep.ts).
  useState(() => {
    try { if (new URLSearchParams(window.location.search).get("schwab")) forgetLoginLink(window.sessionStorage); } catch { /* storage or location unavailable */ }
    return null;
  });

  // Return from Schwab's sign-in page (automatic callback): show the result
  // once, refresh Schwab-fed data, and clean the address bar.
  useEffect(() => {
    let params: URLSearchParams;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const result = params.get("schwab");
    if (!result) return;
    if (result === "connected") {
      toast({ title: "Schwab connected", description: "Live data is loading." });
      void queryClient.invalidateQueries();
    } else {
      const reason = (params.get("reason") || "unknown error").replace(/_/g, " ");
      if (reason === "demo edition") {
        toast({ title: "Sample-data demo", description: "Schwab sign-in is turned off in the demo." });
      } else toast({ title: "Schwab sign-in did not finish", description: `${reason}. Open Settings and try Connect again.`, variant: "destructive" });
    }
    try { window.history.replaceState(null, "", window.location.pathname + window.location.hash); } catch { /* ignore */ }
  }, []);
  const gateActive = showPremarket;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
      <TooltipProvider>
        <Toaster />
        {/* iPhone status bar / Dynamic Island strip (0 px on screens without one).
            The app draws edge to edge (viewport-fit=cover), so this keeps the
            light status-bar text on a dark band in either theme. */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-[10001] bg-black dark:bg-background"
          style={{ height: "env(safe-area-inset-top)" }}
        />
        {__ON_VERCEL__ ? <SpeedInsights /> : null}
        <ConnectionGate>
        <TickerProvider>
          {showPremarket && (
            <PreMarketGate onAcknowledge={() => setShowPremarket(false)} />
          )}
          <div
            className={
              gateActive
                ? "opacity-0 pointer-events-none"
                : "opacity-100 transition-opacity duration-700"
            }
          >
            <Router hook={useHashLocation}>
              <AppRouter />
            </Router>
          </div>
        </TickerProvider>
        </ConnectionGate>
      </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
