import { Avatar } from "@/components/ui";
import { useBorrowerPhoto } from "@/lib/borrowerPhotos";

/** A borrower's uploaded photo as a round avatar; initials when there is no photo or it can't load. */
export function BorrowerAvatar({ id, name, path, size }: { id: string | null | undefined; name: string; path?: string | null; size?: number }) {
  const uri = useBorrowerPhoto(id, path);
  return <Avatar name={name} uri={uri} size={size} />;
}
