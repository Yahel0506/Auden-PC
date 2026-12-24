import { SfPerson } from '@/components/icons/mobile';
import { useProfile } from './store';

/** The Auden profile's picture: the one chosen, else the name's initial, else a person. */
export function ProfilePicture({ size }: { size: number }) {
  const photo = useProfile((s) => s.photo);
  const name = useProfile((s) => s.name);
  return (
    <span className="inline-grid flex-none place-items-center overflow-hidden rounded-full bg-quaternary text-secondary" style={{ width: size, height: size }} aria-hidden="true">
      {photo ? (
        <img className="size-full object-cover" src={photo} alt="" referrerPolicy="no-referrer" />
      ) : name ? (
        <span style={{ fontSize: size * 0.45, fontWeight: 600 }}>{name.slice(0, 1).toUpperCase()}</span>
      ) : (
        <SfPerson size={size * 0.56} />
      )}
    </span>
  );
}
