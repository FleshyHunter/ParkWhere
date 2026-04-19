import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import { Link } from 'react-router-dom';

function ContactUsAdsPage() {
  const contactEmail = 'carparkkaki@gmail.com';
  const contactMailto = `mailto:${contactEmail}?subject=${encodeURIComponent('ParkWhere Advertising Enquiry')}&body=${encodeURIComponent('Hi ParkWhere team,\n\nI would like to advertise my business on ParkWhere.\n\nBusiness Name:\nIndustry:\nMonthly Budget:\nPreferred Start Date:\n\nThanks,')}`;

  const benefits = [
    {
      title: 'Hyper-Local Reach',
      description: 'Target drivers within walking distance of your business.',
      icon: 'bi-geo-alt-fill',
    },
    {
      title: 'High-Intent Users',
      description: 'Reach users who are already on the road and ready to act.',
      icon: 'bi-car-front-fill',
    },
    {
      title: 'Right Time, Right Place',
      description: 'Appear while users are searching for parking or arriving nearby.',
      icon: 'bi-clock-history',
    },
  ];

  const onboardingSteps = [
    {
      title: 'Create your business account',
      description: 'Submit your company details to start the onboarding process.',
    },
    {
      title: 'Complete manual admin review',
      description: 'Our team verifies account legitimacy before activating business features.',
    },
    {
      title: 'Launch and optimize campaigns',
      description: 'Start posting ads and refine messaging based on nearby driver demand.',
    },
  ];

  const idealBusinesses = [
    'Petrol stations',
    'EV charging services',
  ];

  const featuredBusinessVisuals = [
    {
      title: 'Car Workshops',
      description: 'Promote maintenance packages and repair services to nearby drivers.',
      imageUrl: 'https://images.pexels.com/photos/3807277/pexels-photo-3807277.jpeg?auto=compress&cs=tinysrgb&w=1600',
      imageAlt: 'Mechanic working on a car in a workshop',
    },
    {
      title: 'Car Washes',
      description: 'Attract drivers searching for a quick clean right after parking.',
      imageUrl: 'https://images.pexels.com/photos/6873088/pexels-photo-6873088.jpeg?auto=compress&cs=tinysrgb&w=1600',
      imageAlt: 'Car being washed with water spray',
    },
  ];

  return (
    <section className="py-4">
      <BrowserTitle title="Advertise With Us" />
      <PageHeader
        title="Advertise With Us"
        subtitle="Reach drivers near you when it matters most."
        className="mb-4"
      />

      <div
        className="card border-0 shadow-lg mb-4 overflow-hidden"
        style={{
          background: 'radial-gradient(circle at 85% 10%, rgba(255, 214, 102, 0.25) 0%, rgba(255, 214, 102, 0) 35%), linear-gradient(125deg, #0f2a43 0%, #1f4f7c 55%, #3f7ca8 100%)',
        }}
      >
        <div className="card-body p-4 p-lg-5 text-white">
          <div className="row g-4 align-items-center">
            <div className="col-12 col-lg-8">
              <span className="badge rounded-pill text-bg-warning text-dark px-3 py-2 mb-3">Built for location-based conversion</span>
              <h2 className="display-6 fw-bold mb-2">Reach Drivers Near You, Right When They Decide</h2>
              <p className="mb-4 opacity-75">
                ParkWhere connects your business with drivers actively searching for parking nearby.
                Show up at the exact moment they are ready to visit, park, or make a decision.
              </p>
              <div className="d-flex flex-wrap gap-2">
                <Link className="btn btn-warning fw-semibold" to="/createuser?accountType=business">
                  <i className="bi bi-megaphone-fill me-2"></i>Create a Business Account
                </Link>
                <a className="btn btn-outline-light" href={contactMailto}>
                  <i className="bi bi-envelope-fill me-2"></i>Contact Us
                </a>
              </div>
            </div>

            <div className="col-12 col-lg-4">
              <div className="rounded-4 p-3 p-lg-4 h-100" style={{ background: 'rgba(255, 255, 255, 0.14)', backdropFilter: 'blur(3px)' }}>
                <p className="text-uppercase small mb-2 opacity-75">Why this works</p>
                <ul className="list-unstyled mb-0 small d-grid gap-2">
                  <li><i className="bi bi-check-circle-fill me-2"></i>Geo-targeted exposure around your business</li>
                  <li><i className="bi bi-check-circle-fill me-2"></i>Reach drivers actively searching for parking</li>
                  <li><i className="bi bi-check-circle-fill me-2"></i>Easy campaign setup with full control over your ads</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3 mb-4">
        {benefits.map((benefit) => (
          <div key={benefit.title} className="col-12 col-lg-4">
            <div className="card border-0 shadow-sm h-100" style={{ borderTop: '4px solid #3f7ca8' }}>
              <div className="card-body">
                <div className="d-inline-flex align-items-center justify-content-center rounded-circle text-primary mb-3" style={{ width: '38px', height: '38px', background: 'linear-gradient(135deg, #dbeeff 0%, #eef6ff 100%)' }}>
                  <i className={`bi ${benefit.icon}`}></i>
                </div>
                <h3 className="h6 mb-2">{benefit.title}</h3>
                <p className="text-muted mb-0">{benefit.description}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-3">
        <div className="col-12 col-lg-6">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body">
              <h2 className="h5 mb-3">How It Works</h2>
              <div className="d-grid gap-3">
                {onboardingSteps.map((step, index) => (
                  <div key={step.title} className="d-flex align-items-start gap-3">
                    <span
                      className="d-inline-flex align-items-center justify-content-center rounded-circle fw-semibold text-white"
                      style={{ width: '30px', height: '30px', minWidth: '30px', background: '#1f4f7c' }}
                    >
                      {index + 1}
                    </span>
                    <div>
                      <p className="fw-semibold mb-1">{step.title}</p>
                      <p className="text-muted mb-0 small">{step.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body">
              <h2 className="h5 mb-3">Perfect For</h2>
              <div className="row g-3 mb-3">
                {featuredBusinessVisuals.map((visual) => (
                  <div key={visual.title} className="col-12 col-md-6">
                    <div className="card border-0 shadow-sm h-100 overflow-hidden">
                      <img
                        src={visual.imageUrl}
                        alt={visual.imageAlt}
                        className="card-img-top"
                        style={{ height: '150px', objectFit: 'cover' }}
                        loading="lazy"
                      />
                      <div className="card-body">
                        <h3 className="h6 mb-1">{visual.title}</h3>
                        <p className="text-muted small mb-0">{visual.description}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <p className="small text-muted mb-2">Also great for:</p>
              <div className="d-flex flex-wrap gap-2">
                {idealBusinesses.map((businessType) => (
                  <span key={businessType} className="badge text-bg-light border px-3 py-2">{businessType}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center mt-4">
        <p className="fw-semibold mb-0">Turn nearby drivers into your next customers.</p>
      </div>
    </section>
  );
}

export default ContactUsAdsPage;
