export default function Avatar({ person, size = 56 }) {
  if (person?.photo) {
    return <img className="avatar" src={person.photo} alt={person.name || ''} style={{ width: size, height: size }} draggable={false} />;
  }
  return (
    <div className="avatar avatar--placeholder" style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <circle cx="32" cy="24" r="11" fill="currentColor" />
        <path d="M12 56c0-11 9-19 20-19s20 8 20 19z" fill="currentColor" />
      </svg>
    </div>
  );
}
