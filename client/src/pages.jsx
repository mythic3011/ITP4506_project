import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api.js";
import { Banner, Field, Options, Plate, Rail, hkd, offerLine, useDesk } from "./ui.jsx";

function useGate(cap) {
  const { desk } = useDesk();
  const caps = desk.user?.caps ?? {};
  const list = Array.isArray(cap) ? cap : [cap];
  const allowed = desk.user && list.some((item) => caps[item]);
  return { desk, allowed, signedIn: Boolean(desk.user) };
}

function Denied({ signedIn }) {
  if (!signedIn) return <NavigateHome />;
  return (
    <main className="wrap" id="main">
      <h1>This desk is not open for this account</h1>
    </main>
  );
}

function NavigateHome() {
  return (
    <main className="wrap" id="main">
      <h1>Sign in</h1>
      <p>
        <Link to="/sign-in">Sign in</Link> to open this desk.
      </p>
    </main>
  );
}

async function submit(setError, action) {
  setError("");
  try {
    return await action();
  } catch (error) {
    setError(error.message);
    return null;
  }
}

export function LandingPage() {
  const { desk } = useDesk();
  const copy = desk.landing;
  return (
    <>
      <section className="band">
        <div className="wrap">
          <h1>{copy.heroTitle}</h1>
          <p className="lede">{copy.heroLede}</p>
          <p className="row">
            <a className="button" href="#offers">
              {copy.heroCta}
            </a>
            <a className="secondary" href="#cars">
              {copy.orderLabel}
            </a>
          </p>
        </div>
      </section>
      <main className="wrap" id="main">
        <section id="cars">
          <h2>{copy.vehiclesTitle}</h2>
          <div className="plates lift">
            {desk.cars.map((car) => (
              <Plate
                key={car.id}
                car={car}
                action={
                  <Link className="button" to={`/vehicles/${car.id}`}>
                    {copy.orderLabel}
                  </Link>
                }
              />
            ))}
          </div>
          {desk.cars.length === 0 ? <p>No car is listed.</p> : null}
        </section>
        <section className="section" id="offers">
          <h2>{copy.offersTitle}</h2>
          <p className="lede">{copy.offersLede}</p>
          {desk.offers.length ? (
            <ul className="ledger">
              {desk.offers.map((offer) => (
                <li key={offer.code}>
                  <strong>{offer.code}</strong> {offerLine(offer)}
                </li>
              ))}
            </ul>
          ) : (
            <p>No discount code is open today. The cars stay at the sticker price.</p>
          )}
          <ul>
            {desk.financing.map((item) => (
              <li key={item.value || item}>{item.label || item}</li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}

export function SignInPage() {
  const { desk, reload, setNotice } = useDesk();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  if (desk.user) return <p className="wrap">You are already signed in.</p>;
  return (
    <main className="wrap" id="main">
      <h1>The sticker is the record</h1>
      <p className="lede">Sign in to order a Legend Motor car or to open the desk you were given.</p>
      <Banner error={error} />
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const data = await submit(setError, () =>
            api("/api/session", {
              method: "POST",
              body: { email: form.get("email"), password: form.get("password") },
            }),
          );
          if (!data) return;
          await reload();
          setNotice("");
          navigate(data.home || "/");
        }}
      >
        <Field label="Email">
          <input name="email" type="email" autoComplete="username" required />
        </Field>
        <Field label="Password">
          <input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <button type="submit">Sign in</button>
      </form>
      <p>
        <Link to="/register">Create an account</Link> · <Link to="/forgot">Replace a password</Link>
      </p>
    </main>
  );
}

export function RegisterPage() {
  const { desk, setNotice } = useDesk();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const license = desk.licenseField
    ? desk.licenseField.replace(/([A-Z])/g, " $1").replace(/^./, (ch) => ch.toUpperCase())
    : "";
  return (
    <main className="wrap" id="main">
      <h1>Create an account</h1>
      <Banner error={error} />
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const body = Object.fromEntries(form.entries());
          body.consent = form.get("consent") ? "yes" : "";
          const data = await submit(setError, () => api("/api/register", { method: "POST", body }));
          if (!data) return;
          setNotice(data.notice);
          navigate("/sign-in");
        }}
      >
        <Field label="Salutation">
          <select name="salutation" required>
            <Options items={desk.salutations} />
          </select>
        </Field>
        <Field label="Role">
          <select name="role" required>
            <Options items={desk.registerRoles} />
          </select>
        </Field>
        <Field label="First name">
          <input name="firstName" required />
        </Field>
        <Field label="Last name">
          <input name="lastName" required />
        </Field>
        <Field label="Email">
          <input name="email" type="email" autoComplete="username" required />
        </Field>
        <Field label="Mobile">
          <input name="mobile" type="tel" required />
        </Field>
        {license ? (
          <Field label={license}>
            <input name="deskKey" autoComplete="off" />
          </Field>
        ) : null}
        <Field label="Password" hint="At least 8 characters">
          <input name="password" type="password" autoComplete="new-password" minLength="8" required />
        </Field>
        <Field label="Repeat password">
          <input name="passwordRepeat" type="password" autoComplete="new-password" required />
        </Field>
        <label className="check">
          <input type="checkbox" name="consent" value="yes" required />
          <span>Consent</span>
        </label>
        <button type="submit">Create account</button>
      </form>
    </main>
  );
}

export function ForgotPage() {
  return (
    <main className="wrap" id="main">
      <h1>Replace a password</h1>
      <p className="lede">Sign in, then change the password from your profile. An email alone cannot replace a password.</p>
      <p>
        <Link to="/sign-in">Sign in</Link>
      </p>
    </main>
  );
}

export function ShowroomPage() {
  const gate = useGate("showroom");
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const type = params.get("type") ?? "";
  const fuel = params.get("fuel") ?? "";
  useEffect(() => {
    if (!gate.allowed) return;
    let active = true;
    setError("");
    api(`/api/showroom?type=${encodeURIComponent(type)}&fuel=${encodeURIComponent(fuel)}`)
      .then((result) => {
        if (active) setData({ ...result, queryType: type, queryFuel: fuel });
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => { active = false; };
  }, [gate.allowed, type, fuel]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>The sticker is the record</h1>
      <p className="lede">Pick a car from the Legend Motor list. The plate carries the code, the paint, and the price.</p>
      <Banner error={error} />
      <form
        className="filters"
        key={`${type}:${fuel}:${(data?.types ?? []).join(",")}`}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setParams({ type: form.get("type") || "", fuel: form.get("fuel") || "" });
        }}
      >
        <Field label="Type">
          <select name="type" defaultValue={type}>
            <option value="">Any type</option>
            <Options items={data?.types ?? []} />
          </select>
        </Field>
        <Field label="Fuel">
          <select name="fuel" defaultValue={fuel}>
            <option value="">Any fuel</option>
            <Options items={data?.fuels ?? []} />
          </select>
        </Field>
        <button type="submit">Filter</button>
      </form>
      <div className="plates">
        {(data?.queryType === type && data?.queryFuel === fuel ? data.cars : []).map((car) => (
          <Plate
            key={car.id}
            car={car}
            action={
              <Link className="button" to={`/vehicles/${car.id}`}>
                Open the sticker
              </Link>
            }
          />
        ))}
      </div>
    </main>
  );
}

export function VehiclePage() {
  const { id } = useParams();
  const { desk, setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setLocal] = useState("");
  const [wishPending, setWishPending] = useState(false);
  useEffect(() => {
    api(`/api/vehicles/${id}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [id]);
  if (error && !data) {
    return (
      <main className="wrap" id="main">
        <h1>That car is not on the list</h1>
      </main>
    );
  }
  if (!data) return <main className="wrap" id="main"><p>Opening the sticker.</p></main>;
  const { car } = data;
  const caps = desk.user?.caps ?? {};
  return (
    <main className="wrap" id="main">
      <Banner notice={notice} error={error} />
      <div className="desk-grid">
        <Plate car={car} />
        <div className="stack">
          {caps.wishlist ? (
            <button
              className="secondary"
              type="button"
              disabled={wishPending}
              onClick={async () => {
                setWishPending(true);
                setLocal("");
                const next = await submit(setError, () =>
                  api("/api/wishlist", { method: "POST", body: { vehicle: car.id } }),
                );
                setWishPending(false);
                if (!next) return;
                setLocal(next.notice);
                setData((current) =>
                  current?.car.id === car.id ? { ...current, wished: next.wished } : current,
                );
              }}
            >
              {data.wished ? "Remove from wishlist" : "Save to wishlist"}
            </button>
          ) : null}
          {caps.checkout ? (
            <Link className="button" to={`/checkout?vehicle=${car.id}`}>
              {desk.landing.orderLabel}
            </Link>
          ) : desk.user ? null : (
            <Link className="button" to="/sign-in">
              {desk.landing.orderLabel}
            </Link>
          )}
          {car.plans.length ? (
            <div>
              <h2>Plans on the sticker</h2>
              <ul>
                {car.plans.map((plan) => (
                  <li key={plan.index}>
                    {plan.name} · {hkd(plan.annualCents)}
                    {caps.showroom ? (
                      <>
                        {" "}
                        <button
                          type="button"
                          onClick={async () => {
                            const next = await submit(setError, () =>
                              api("/api/policies", {
                                method: "POST",
                                body: { vehicle: car.id, plan: plan.index },
                              }),
                            );
                            if (!next) return;
                            setLocal(next.notice);
                            setNotice(next.notice);
                          }}
                        >
                          Bind this plan
                        </button>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {caps.testDrive ? (
            <form
              className="form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const next = await submit(setError, () =>
                  api("/api/test-drives", {
                    method: "POST",
                    body: { vehicle: car.id, ...Object.fromEntries(form.entries()) },
                  }),
                );
                if (!next) return;
                setLocal(next.notice);
                event.currentTarget.reset();
              }}
            >
              <h2>Book a test drive</h2>
              <Field label="Name"><input name="name" required /></Field>
              <Field label="Email"><input name="email" type="email" required /></Field>
              <Field label="Phone"><input name="phone" required /></Field>
              <Field label="Date"><input name="date" type="date" required /></Field>
              <Field label="Time"><input name="time" type="time" required /></Field>
              <button type="submit">Book</button>
            </form>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export function WishlistPage() {
  const gate = useGate("wishlist");
  const [cars, setCars] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!gate.allowed) return;
    api("/api/wishlist").then((data) => setCars(data.cars)).catch((err) => setError(err.message));
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>Wishlist</h1>
      <Banner error={error} />
      <div className="plates">
        {(cars ?? []).map((car) => (
          <Plate key={car.id} car={car} action={<Link className="button" to={`/vehicles/${car.id}`}>Open the sticker</Link>} />
        ))}
      </div>
      {cars && cars.length === 0 ? <p>No saved cars.</p> : null}
    </main>
  );
}

export function CheckoutPage() {
  const gate = useGate("checkout");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { desk, setNotice } = useDesk();
  const [car, setCar] = useState(null);
  const [error, setError] = useState("");
  const vehicle = params.get("vehicle") ?? "";
  useEffect(() => {
    if (!gate.allowed) return;
    api(`/api/checkout?vehicle=${encodeURIComponent(vehicle)}`)
      .then((data) => setCar(data.car))
      .catch((err) => setError(err.message));
  }, [gate.allowed, vehicle]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  if (error && !car) {
    return (
      <main className="wrap" id="main">
        <h1>That car is not on the list</h1>
      </main>
    );
  }
  if (!car) return <main className="wrap" id="main"><p>Opening the order.</p></main>;
  return (
    <main className="wrap" id="main">
      <h1>Order {car.model}</h1>
      <Banner error={error} />
      <div className="desk-grid">
        <Plate car={car} />
        <form
          className="form"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const body = Object.fromEntries(form.entries());
            body.vehicle = car.id;
            body.upgrades = form.getAll("upgrade");
            const data = await submit(setError, () => api("/api/orders", { method: "POST", body }));
            if (!data) return;
            setNotice(data.notice);
            navigate("/orders");
          }}
        >
          <Field label="Paint">
            <select name="color" required>
              <Options items={car.colors} />
            </select>
          </Field>
          {car.upgrades.length ? (
            <fieldset>
              <legend>Upgrades</legend>
              {car.upgrades.map((item) => (
                <label className="check" key={`${item.group}:${item.name}`}>
                  <input type="checkbox" name="upgrade" value={`${item.group}:${item.name}`} />
                  <span>
                    {item.name} · {hkd(item.cents)}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <Field label="Licence address">
            <input name="licenseAddress" required />
          </Field>
          <Field label="Financing">
            <select name="financing" required>
              <Options items={desk.financing} />
            </select>
          </Field>
          <Field label="Payment">
            <select name="payment" required>
              <Options items={desk.payments} />
            </select>
          </Field>
          <Field label="Discount code">
            <input name="discount" autoComplete="off" />
          </Field>
          <h2>Trade-in</h2>
          <p className="quiet">Leave this blank to skip. The figure comes from the desk schedule, not a market quote.</p>
          <Field label="Make"><input name="tradeMake" /></Field>
          <Field label="Model"><input name="tradeModel" /></Field>
          <Field label="Year"><input name="tradeYear" inputMode="numeric" /></Field>
          <Field label="Mileage"><input name="tradeMileage" inputMode="numeric" /></Field>
          <Field label="Condition">
            <select name="tradeCondition">
              <option value="">No trade-in</option>
              <Options items={desk.conditions} />
            </select>
          </Field>
          <button type="submit">Place order</button>
        </form>
      </div>
    </main>
  );
}

export function OrdersPage() {
  const gate = useGate(["salesOrders", "manageSalesOrders"]);
  const { desk, setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  function load() {
    api("/api/orders").then(setData).catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (gate.allowed) load();
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>Orders</h1>
      <Banner error={error} />
      <table className="table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Car</th>
            <th>Amount due</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {(data?.orders ?? []).map((order) => (
            <tr key={order.id}>
              <td>{order.id}</td>
              <td>
                {order.make} {order.model}
              </td>
              <td>{hkd(order.totalCents)}</td>
              <td>
                {data.canManage ? (
                  <form
                    className="filters"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const status = new FormData(event.currentTarget).get("status");
                      const next = await submit(setError, () =>
                        api(`/api/orders/${order.id}`, { method: "POST", body: { status } }),
                      );
                      if (!next) return;
                      setNotice(next.notice);
                      load();
                    }}
                  >
                    <select name="status" defaultValue={order.status}>
                      <Options items={desk.orderStatuses} />
                    </select>
                    <button type="submit">Update</button>
                  </form>
                ) : (
                  order.status
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data && data.orders.length === 0 ? <p>No orders yet.</p> : null}
    </main>
  );
}

export function CoverPage() {
  const gate = useGate("cover");
  const { desk } = useDesk();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [quote, setQuote] = useState(null);
  const [draft, setDraft] = useState(null);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <Rail current="estimate" />
      <h1>Estimate</h1>
      <p className="lede">The reserve price is the estimate formula from the insurance desk. It is not a new tariff.</p>
      <Banner error={error} />
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = Object.fromEntries(new FormData(event.currentTarget).entries());
          setDraft(body);
          const next = await submit(setError, () => api("/api/cover", { method: "POST", body }));
          if (next) setQuote(next);
        }}
      >
        <Field label="Car brand">
          <select name="brand" required defaultValue={quote?.input.brand}>
            <Options items={desk.quoteBrands} />
          </select>
        </Field>
        <Field label="Cover type">
          <select name="type" required defaultValue={quote?.input.type}>
            <Options items={desk.quoteTypes} />
          </select>
        </Field>
        <Field label="Driver age">
          <input name="age" type="number" min={desk.rules.minAge} required defaultValue={quote?.input.age ?? ""} />
        </Field>
        <Field label="Driving experience">
          <select name="experience" required defaultValue={quote?.input.experience}>
            <Options items={desk.rules.experiences} />
          </select>
        </Field>
        <Field label="Payment">
          <select name="payment" required defaultValue={quote?.input.paymentMethod}>
            <Options items={desk.rules.payments} />
          </select>
        </Field>
        <Field label="Insured drivers">
          <input
            name="drivers"
            type="number"
            min={desk.rules.driverMin}
            max={desk.rules.driverMax}
            required
            defaultValue={quote?.input.drivers ?? desk.rules.driverMin}
          />
        </Field>
        <Field label="Effective date">
          <input name="effective" type="date" min={desk.rules.earliest} required />
        </Field>
        <button type="submit">Calculate reserve price</button>
      </form>
      {quote && draft ? (
        <section className="quote-sheet">
          <p className="price">{hkd(quote.amountCents)}</p>
          <p>From {quote.basis}. Each stage replaces the figure above it. Extra drivers are added at the end.</p>
          <ul className="ledger">
            {(quote.steps ?? []).map((step) => (
              <li key={step.label}>
                <span>{step.label}</span>
                <strong>{hkd(step.cents)}</strong>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => navigate("/cover/apply", { state: { draft, quote } })}>
            Continue to details
          </button>
        </section>
      ) : null}
    </main>
  );
}

export function ApplyPage() {
  const gate = useGate("cover");
  const { state } = useLocation();
  const navigate = useNavigate();
  const { setNotice } = useDesk();
  const [error, setError] = useState("");
  const draft = state?.draft;
  const quote = state?.quote;
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  if (!draft || !quote) {
    return (
      <main className="wrap" id="main">
        <h1>Details</h1>
        <p>
          Calculate a reserve price first. <Link to="/cover">Back to the estimate</Link>
        </p>
      </main>
    );
  }
  return (
    <main className="wrap" id="main">
      <Rail current="details" />
      <h1>Details</h1>
      <p className="lede">
        Reserve price {hkd(quote.amountCents)} from {quote.basis}. These details are stored on the cover. They do not change the formula.
      </p>
      <Banner error={error} />
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const person = Object.fromEntries(new FormData(event.currentTarget).entries());
          const next = await submit(setError, () =>
            api("/api/policies", { method: "POST", body: { ...draft, ...person, details: "yes" } }),
          );
          if (!next) return;
          setNotice(next.notice);
          navigate(next.id ? `/policies/${next.id}` : "/policies");
        }}
      >
        <Field label="First name"><input name="firstName" required /></Field>
        <Field label="Last name"><input name="lastName" required /></Field>
        <Field label="Email"><input name="email" type="email" required /></Field>
        <Field label="Mobile"><input name="mobile" type="tel" required /></Field>
        <Field label="HKID"><input name="hkid" required /></Field>
        <Field label="Occupation"><input name="occupation" required /></Field>
        <button type="submit">Bind this cover</button>
      </form>
    </main>
  );
}

export function PolicyPage() {
  const { id } = useParams();
  const gate = useGate(["policies", "managePolicies"]);
  const { desk, setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  function load() {
    api("/api/policies")
      .then(setData)
      .catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (gate.allowed) load();
  }, [gate.allowed, id]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  const policy = data?.policies?.find((row) => String(row.id) === String(id));
  if (data && !policy) {
    return (
      <main className="wrap" id="main">
        <h1>That cover is not on the desk</h1>
      </main>
    );
  }
  if (!policy) {
    return (
      <main className="wrap" id="main">
        <p>Opening the cover.</p>
      </main>
    );
  }
  const record = policy.record ?? {};
  const facts = [
    ["Brand", record.brand],
    ["Cover", record.type || record.planName],
    ["Basis", record.basis],
    ["Holder", [record.firstName, record.lastName].filter(Boolean).join(" ")],
    ["Email", record.email],
    ["Mobile", record.mobile],
    ["HKID", record.hkid],
    ["Occupation", record.occupation],
    ["Effective", record.effective],
  ].filter(([, value]) => value);
  return (
    <main className="wrap" id="main">
      <Rail current="cover" />
      <h1>Policy {policy.id}</h1>
      <Banner error={error} />
      <div className="desk-grid">
        <article className="plate">
          <header>
            <div>
              <h2>{record.planName || record.brand || "Cover"}</h2>
              <p>{policy.status}</p>
            </div>
          </header>
          <p className="price">{hkd(policy.annualCents)}</p>
          <dl className="specs">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </article>
        <div className="stack">
          {data.canManage ? (
            <form
              className="form"
              onSubmit={async (event) => {
                event.preventDefault();
                const status = new FormData(event.currentTarget).get("status");
                const next = await submit(setError, () =>
                  api(`/api/policies/${policy.id}`, { method: "POST", body: { status } }),
                );
                if (!next) return;
                setNotice(next.notice);
                load();
              }}
            >
              <Field label="Status">
                <select name="status" defaultValue={policy.status}>
                  <Options items={desk.policyStatuses} />
                </select>
              </Field>
              <button type="submit">Update status</button>
            </form>
          ) : (
            <p className="status-mark">{policy.status}</p>
          )}
          <h2>Claims</h2>
          <ul className="ledger">
            {policy.claims.map((claim) => (
              <li key={claim.id}>
                <span>
                  Claim {claim.id}
                  {claim.record.location ? ` · ${claim.record.location}` : ""}
                </span>
                <strong>{claim.status}</strong>
              </li>
            ))}
          </ul>
          {policy.claims.length === 0 ? <p>No claim is open.</p> : null}
          {data.canManage
            ? policy.claims.map((claim) => (
                <form
                  className="filters"
                  key={`status-${claim.id}`}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const status = new FormData(event.currentTarget).get("status");
                    const next = await submit(setError, () =>
                      api(`/api/claims/${claim.id}`, { method: "POST", body: { status } }),
                    );
                    if (!next) return;
                    setNotice(next.notice);
                    load();
                  }}
                >
                  <Field label={`Claim ${claim.id}`}>
                    <select name="status" defaultValue={claim.status}>
                      <Options items={desk.claimStatuses} />
                    </select>
                  </Field>
                  <button type="submit">Update claim</button>
                </form>
              ))
            : null}
          {data.canClaim ? (
            <form
              className="form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = Object.fromEntries(new FormData(event.currentTarget).entries());
                const next = await submit(setError, () =>
                  api("/api/claims", { method: "POST", body: { policy: policy.id, ...form } }),
                );
                if (!next) return;
                setNotice(next.notice);
                event.currentTarget.reset();
                load();
              }}
            >
              <h2>Open a claim</h2>
              <Field label="Driver name"><input name="driverName" required /></Field>
              <Field label="Licence number"><input name="licenseNumber" required /></Field>
              <Field label="Driver identity"><input name="driverId" required /></Field>
              <Field label="Incident date"><input name="incident" type="date" required /></Field>
              <Field label="Time"><input name="time" type="time" required /></Field>
              <Field label="Location"><input name="location" required /></Field>
              <Field label="Police file"><input name="policeFile" /></Field>
              <Field label="Passengers"><input name="passengers" inputMode="numeric" /></Field>
              <Field label="Witness"><input name="witnessName" /></Field>
              <Field label="Witness phone"><input name="witnessPhone" /></Field>
              <Field label="Injured person"><input name="injured" /></Field>
              <Field label="What happened"><textarea name="description" required /></Field>
              <button type="submit">Open a claim</button>
            </form>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export function PoliciesPage() {
  const gate = useGate(["policies", "managePolicies"]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!gate.allowed) return;
    api("/api/policies").then(setData).catch((err) => setError(err.message));
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <Rail current="cover" />
      <h1>Policies</h1>
      <p className="lede">Open a cover to see the holder, the status, and any claim.</p>
      <Banner error={error} />
      <ul className="ledger">
        {(data?.policies ?? []).map((policy) => (
          <li key={policy.id}>
            <Link to={`/policies/${policy.id}`}>
              Policy {policy.id} · {policy.record.planName || policy.record.brand || "Cover"}
            </Link>
            <strong>
              {policy.status} · {hkd(policy.annualCents)}
            </strong>
          </li>
        ))}
      </ul>
      {data && data.policies.length === 0 ? <p>No policies yet.</p> : null}
    </main>
  );
}

export function InventoryPage() {
  const gate = useGate("inventory");
  const { setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  function load() {
    api("/api/inventory").then(setData).catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (gate.allowed) load();
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>Inventory</h1>
      <Banner error={error} />
      <div className="stack">
        {(data?.cars ?? []).map((car) => (
          <form
            className="form"
            key={car.id}
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const next = await submit(setError, () =>
                api(`/api/inventory/${car.id}`, {
                  method: "POST",
                  body: { price: form.get("price"), listed: form.get("listed") ? "yes" : "" },
                }),
              );
              if (!next) return;
              setNotice(next.notice);
              load();
            }}
          >
            <strong>
              {car.make} {car.model}
            </strong>
            <Field label="Price in HKD">
              <input name="price" inputMode="decimal" defaultValue={car.price} required />
            </Field>
            <label className="check">
              <input type="checkbox" name="listed" defaultChecked={car.listed} />
              <span>Listed</span>
            </label>
            <button type="submit">Save</button>
          </form>
        ))}
      </div>
      <h2 className="section">Test drives</h2>
      <ul>
        {(data?.drives ?? []).map((row) => (
          <li key={row.id}>
            {row.record.name} · car {row.vehicleId} · {row.record.date} {row.record.time}
          </li>
        ))}
      </ul>
      {data && data.drives.length === 0 ? <p>No bookings.</p> : null}
      <h2 className="section">Messages</h2>
      <ul>
        {(data?.inquiries ?? []).filter((item) => item.subject).map((item) => (
          <li key={`${item.subject}-${item.status}`}>
            {item.subject} · {item.status}
          </li>
        ))}
      </ul>
    </main>
  );
}

export function DiscountsPage() {
  const gate = useGate("discounts");
  const { setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  function load() {
    api("/api/discounts").then(setData).catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (gate.allowed) load();
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>Discount codes</h1>
      <Banner error={error} />
      <table className="table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Type</th>
            <th>Value</th>
            <th>Expires</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {(data?.codes ?? []).map((row) => (
            <tr key={row.code}>
              <td>{row.code}</td>
              <td>{row.type}</td>
              <td>{row.value}</td>
              <td>{row.until || "None"}</td>
              <td>{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="form section"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = Object.fromEntries(new FormData(event.currentTarget).entries());
          const next = await submit(setError, () => api("/api/discounts", { method: "POST", body }));
          if (!next) return;
          setNotice(next.notice);
          event.currentTarget.reset();
          load();
        }}
      >
        <Field label="Code"><input name="code" required /></Field>
        <Field label="Type">
          <select name="type" required>
            <Options items={data?.types ?? []} />
          </select>
        </Field>
        <Field label="Value"><input name="value" inputMode="decimal" required /></Field>
        <Field label="Expiration"><input name="expiration" type="date" /></Field>
        <Field label="Description"><input name="description" required /></Field>
        <button type="submit">Add code</button>
      </form>
    </main>
  );
}

export function AccountsPage() {
  const gate = useGate("accounts");
  const { desk, setNotice } = useDesk();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  function load() {
    api("/api/accounts").then(setData).catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (gate.allowed) load();
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  return (
    <main className="wrap" id="main">
      <h1>Accounts</h1>
      <Banner error={error} />
      <table className="table">
        <thead>
          <tr>
            <th>Email</th>
            <th>Role</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {(data?.accounts ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.email}</td>
              {row.id === data.self ? (
                <>
                  <td>{row.role}</td>
                  <td>{row.status}</td>
                  <td>This account</td>
                </>
              ) : (
                <td colSpan="3">
                  <form
                    className="filters"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      const next = await submit(setError, () =>
                        api(`/api/accounts/${row.id}`, {
                          method: "POST",
                          body: { role: form.get("role"), status: form.get("status") },
                        }),
                      );
                      if (!next) return;
                      setNotice(next.notice);
                      load();
                    }}
                  >
                    <select name="role" defaultValue={row.role}>
                      <Options items={desk.roles} />
                    </select>
                    <select name="status" defaultValue={row.status}>
                      <Options items={desk.statuses} />
                    </select>
                    <button type="submit">Save</button>
                  </form>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

export function StatisticsPage() {
  const gate = useGate("statistics");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!gate.allowed) return;
    api("/api/statistics").then(setData).catch((err) => setError(err.message));
  }, [gate.allowed]);
  if (!gate.allowed) return <Denied signedIn={gate.signedIn} />;
  const rows = data
    ? [
        ...data.accounts.map((row) => [`Accounts · ${row.role} · ${row.status}`, String(row.count)]),
        ["Listed cars", String(data.listedCars)],
        ["Orders", String(data.orders)],
        ["Order amount", hkd(data.orderCents)],
        ["Policies", String(data.policies)],
        ...data.claims.map((row) => [`Claims · ${row.status}`, String(row.count)]),
      ]
    : [];
  return (
    <main className="wrap" id="main">
      <h1>Statistics</h1>
      <p className="quiet">Counts from the desk. Nothing here is a forecast.</p>
      <Banner error={error} />
      <table className="table">
        <thead>
          <tr>
            <th>Count</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

export function ProfilePage() {
  const { desk, reload, setNotice } = useDesk();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  if (!desk.user) return <NavigateHome />;
  const profile = desk.user.profile ?? {};
  const skip = new Set(["password", "orders", "id", "role", "status", "email"]);
  const fields = Object.entries(profile).filter(
    ([key, value]) => !skip.has(key) && (typeof value === "string" || value == null),
  );
  return (
    <main className="wrap" id="main">
      <h1>Profile</h1>
      <p>{desk.user.email}</p>
      <Banner error={error} />
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = Object.fromEntries(new FormData(event.currentTarget).entries());
          const next = await submit(setError, () => api("/api/profile", { method: "POST", body }));
          if (!next) return;
          setNotice(next.notice);
          if (String(body.newPassword ?? "").trim()) {
            navigate("/sign-in");
            return;
          }
          await reload();
        }}
      >
        {fields.map(([key, value]) => (
          <Field
            key={key}
            label={key.replace(/([A-Z])/g, " $1").replace(/^./, (ch) => ch.toUpperCase())}
          >
            <input name={key} defaultValue={value ?? ""} />
          </Field>
        ))}
        <Field label="Current password">
          <input name="currentPassword" type="password" autoComplete="current-password" />
        </Field>
        <Field label="New password">
          <input name="newPassword" type="password" autoComplete="new-password" minLength="8" />
        </Field>
        <Field label="Repeat password">
          <input name="passwordRepeat" type="password" autoComplete="new-password" />
        </Field>
        <button type="submit">Save profile</button>
      </form>
    </main>
  );
}
