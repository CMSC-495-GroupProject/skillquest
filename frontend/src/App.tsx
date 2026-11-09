import { Navigate, Route, Routes } from "react-router-dom";
import { homeFor, useAuth } from "./auth/AuthContext";
import Admin from "./pages/Admin";
import Catalog from "./pages/Catalog";
import EmployeeHome from "./pages/Home";
import Login from "./pages/Login";
import Recommendations from "./pages/Recommendations";
import QuickCheck from "./pages/QuickCheck";
import { ReviewDetail, ReviewQueue } from "./pages/Reviews";
import Roadmap from "./pages/Roadmap";
import Assessment from "./pages/Assessment";
import { ProfilePage } from "./pages/Skills";
import { PageSkeleton } from "./ui/components";
import { AppShell, NotFound, RequireRole } from "./ui/Shell";

function Home() {
  const { me, loading } = useAuth();
  if (loading) return <PageSkeleton />;
  return <Navigate to={me ? homeFor(me) : "/login"} replace />;
}

const employee = ["employee"] as const;
const reviewers = ["manager", "admin"] as const;

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/home" element={<RequireRole roles={[...employee]}><EmployeeHome /></RequireRole>} />
        <Route path="/catalog" element={<RequireRole roles={["employee", "manager", "admin"]}><Catalog /></RequireRole>} />
        <Route path="/assessment" element={<RequireRole roles={[...employee]}><Assessment /></RequireRole>} />
        <Route path="/profile" element={<RequireRole roles={[...employee]}><ProfilePage /></RequireRole>} />
        <Route path="/quick-check/:skillId" element={<RequireRole roles={[...employee]}><QuickCheck /></RequireRole>} />
        <Route path="/recommendations" element={<RequireRole roles={[...employee]}><Recommendations /></RequireRole>} />
        <Route path="/roadmap" element={<RequireRole roles={[...employee]}><Roadmap /></RequireRole>} />
        <Route path="/badges" element={<Navigate to="/profile#achievements" replace />} />
        <Route path="/reviews" element={<RequireRole roles={[...reviewers]}><ReviewQueue /></RequireRole>} />
        <Route path="/reviews/:id" element={<RequireRole roles={[...reviewers]}><ReviewDetail /></RequireRole>} />
        <Route path="/admin" element={<RequireRole roles={["admin"]}><Admin /></RequireRole>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
