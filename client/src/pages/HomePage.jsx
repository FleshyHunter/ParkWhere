import { Link } from 'react-router-dom';

function HomePage() {
  return (
    <main className="py-4">
      <div className="bg-primary text-white text-center rounded py-4">
        <h1 className="display-5 fw-bold">Carpark-Kaki User Portal</h1>
        <p className="lead mb-0">Manage your account and access carpark APIs.</p>
      </div>

      <section className="my-4">
        <div className="row g-3">
          <div className="col-12 col-md-4">
            <div className="card h-100">
              <div className="card-body">
                <h2 className="h5">Create Account</h2>
                <p className="text-muted">Sign up with name, email, and password.</p>
                <Link className="btn btn-outline-primary" to="/createuser">Go</Link>
              </div>
            </div>
          </div>
          <div className="col-12 col-md-4">
            <div className="card h-100">
              <div className="card-body">
                <h2 className="h5">Update Profile</h2>
                <p className="text-muted">Change your profile details and request email updates.</p>
                <Link className="btn btn-outline-primary" to="/updateprofile">Go</Link>
              </div>
            </div>
          </div>
          <div className="col-12 col-md-4">
            <div className="card h-100">
              <div className="card-body">
                <h2 className="h5">Carpark Data</h2>
                <p className="text-muted">Open the existing carpark API playground.</p>
                <Link className="btn btn-outline-primary" to="/carpark">Go</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default HomePage;
