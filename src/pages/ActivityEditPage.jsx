import { Navigate, useNavigate, useParams } from "react-router";
import ActivityLoader from "../components/ActivityLoader.jsx";
import AiActivityBuilderPage from "./AiActivityBuilderPage.jsx";

export default function ActivityEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  return (
    <ActivityLoader key={id} id={id}>
      {(activity) => {
        if (activity.source !== "ai") {
          return <Navigate to={`/activities/${encodeURIComponent(activity.id)}`} replace />;
        }
        return (
          <AiActivityBuilderPage
            key={activity.id}
            initialActivity={activity}
            onSaved={(saved) =>
              navigate(
                `/activities/${encodeURIComponent(saved.id)}`,
                { replace: true, state: { saved: true } },
              )
            }
          />
        );
      }}
    </ActivityLoader>
  );
}
