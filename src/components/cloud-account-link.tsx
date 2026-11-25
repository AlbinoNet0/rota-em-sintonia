import { Link } from "@tanstack/react-router";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
export function CloudAccountLink() {
  return (
    <Button asChild variant="outline">
      <Link to="/cloud">
        <UserRound />
        Minha conta
      </Link>
    </Button>
  );
}
