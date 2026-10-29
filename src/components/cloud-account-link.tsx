import { Link } from "@tanstack/react-router";
import { Cloud } from "lucide-react";
import { useCloudAccount } from "@/lib/cloud-account";
import { Button } from "@/components/ui/button";
export function CloudAccountLink() {
  const { user } = useCloudAccount();
  return <Button asChild variant="outline"><Link to={user ? "/cloud" : "/auth"}><Cloud />{user ? "Minha conta Cloud" : "Entrar no Cloud"}</Link></Button>;
}