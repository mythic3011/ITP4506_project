import { createContext, useContext } from "react";
import { Link, NavLink } from "react-router-dom";

const DeskContext = createContext(null);

export function DeskProvider({ value, children }) {
  return <DeskContext.Provider value={value}>{children}</DeskContext.Provider>;
}

export function useDesk() {
  return useContext(DeskContext);
}

export function hkd(cents) {
  const value = Number(cents || 0) / 100;
  const whole = Number.isInteger(value);
  return new Intl.NumberFormat("en-HK", {
    style: "currency",
    currency: "HKD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(value);
}

export function labelOf(item) {
  if (item && typeof item === "object") return item.label ?? item.value ?? "";
  return String(item ?? "");
}

export function valueOf(item) {
  if (item && typeof item === "object") return item.value ?? item.label ?? "";
  return String(item ?? "");
}

const LINKS = [
  ["showroom", "/showroom", "Showroom"],
  ["wishlist", "/wishlist", "Wishlist"],
  ["salesOrders", "/orders", "Orders"],
  ["manageSalesOrders", "/orders", "Orders"],
  ["cover", "/cover", "Insurance"],
  ["policies", "/policies", "Policies"],
  ["managePolicies", "/policies", "Policies"],
  ["inventory", "/inventory", "Inventory"],
  ["discounts", "/discounts", "Discount codes"],
  ["accounts", "/accounts", "Accounts"],
  ["statistics", "/statistics", "Statistics"],
];

export function Shell({ children }) {
  const { desk, signOut, notice } = useDesk();
  const caps = desk?.user?.caps ?? {};
  const seen = new Set();
  const links = LINKS.filter(([cap, href]) => {
    if (!caps[cap] || seen.has(href)) return false;
    seen.add(href);
    return true;
  });
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <Link className="mark" to="/">
          Legend Motor
        </Link>
        <nav className="nav" aria-label="Desk">
          {links.map(([, href, label]) => (
            <NavLink key={href} to={href}>
              {label}
            </NavLink>
          ))}
          {desk?.user ? (
            <>
              <NavLink to="/profile">Profile</NavLink>
              <button className="secondary" type="button" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <NavLink to="/sign-in">Sign in</NavLink>
          )}
        </nav>
      </header>
      {notice ? (
        <div className="wrap">
          <Banner notice={notice} />
        </div>
      ) : null}
      {children}
    </>
  );
}

export function Banner({ notice, error }) {
  if (!notice && !error) return null;
  return (
    <p className={error ? "banner error" : "banner"} role="status">
      {error || notice}
    </p>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small className="hint">{hint}</small> : null}
    </label>
  );
}

export function Options({ items, selected }) {
  return (items ?? []).map((item) => {
    const value = valueOf(item);
    return (
      <option key={value} value={value}>
        {labelOf(item)}
      </option>
    );
  });
}

export function Rail({ current }) {
  const steps = [
    ["estimate", "/cover", "Estimate"],
    ["details", "/cover/apply", "Details"],
    ["cover", "/policies", "Policies"],
  ];
  return (
    <ol className="rail">
      {steps.map(([key, href, label]) => (
        <li key={key} aria-current={key === current ? "step" : undefined}>
          <Link to={href}>{label}</Link>
        </li>
      ))}
    </ol>
  );
}

export function Plate({ car, action }) {
  const specs = [
    ["Year", car.year],
    ["Type", car.carType],
    ["Fuel", car.fuelType],
    ["Drive", car.drivetrain],
    ["Power", car.horsepower ? `${car.horsepower} hp` : ""],
  ].filter(([, value]) => value !== "" && value != null);
  return (
    <article className="plate">
      <header>
        <div>
          <h2>{car.model}</h2>
          <p>
            {car.make} {car.modelCode}
          </p>
        </div>
      </header>
      {car.image ? (
        <img src={car.image} alt={`${car.make} ${car.model}`} width="640" height="360" />
      ) : null}
      <dl className="specs">
        {specs.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <footer className="plate-foot">
        <p className="price">{hkd(car.priceCents)}</p>
        {action}
      </footer>
    </article>
  );
}

export function offerLine(offer) {
  const amount = offer.type === "percentage" ? `${offer.value}%` : hkd(Math.round(Number(offer.value) * 100));
  const note = offer.description ? `${offer.description}. ` : "";
  const until = offer.until ? ` Until ${offer.until}.` : "";
  return `${note}${amount}.${until}`;
}
