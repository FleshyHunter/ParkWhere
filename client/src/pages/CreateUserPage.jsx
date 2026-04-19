import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import userService from '../services/userService';
import { OPEN_LOGIN_MODAL_EVENT_NAME } from '../components/PushNotifications';
import { PersonalInfoCard } from '../components/PersonalInfoCard';
import { PasswordCard } from '../components/PasswordCard';


const initialFormData = {
	name: '',
	email: '',
	companyName: '',
	companyDescription: '',
	password: '',
	confirmPassword: '',
};

function CreateUserPage({ onAddMessage }) {
	const [searchParams] = useSearchParams();
	const accountType = String(searchParams.get('accountType') || '').toLowerCase();
	const isBusinessRegistration = accountType === 'business';
	const [formData, setFormData] = useState(initialFormData);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const handleChange = (event) => {
		const { name, value } = event.target;
		setFormData((prev) => ({ ...prev, [name]: value }));
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setIsSubmitting(true);

		try {
			const payload = {
				name: formData.name,
				email: formData.email,
				password: formData.password,
				confirmPassword: formData.confirmPassword,
				role: isBusinessRegistration ? 'business' : 'user',
			};

			if (isBusinessRegistration) {
				payload.companyName = formData.companyName;
				payload.companyDescription = formData.companyDescription;
			}

			const result = await userService.register(payload);
			onAddMessage?.({
				type: 'success',
				title: isBusinessRegistration ? 'Business account submitted' : 'Account created',
				content: isBusinessRegistration
					? (result?.user?.email
						? `Business account ${result.user.email} has been created. Please verify your email first. Business access will be enabled only after manual admin approval.`
						: 'Business account has been created. Please verify your email first. Business access will be enabled only after manual admin approval.')
					: (result?.user?.email
						? `User ${result.user.email} has been created successfully. Please click on the link sent to your email to verify your account.`
						: 'User has been created successfully. Please check your email to verify your account.'),
			});
			setFormData(initialFormData);
		} catch (err) {
			onAddMessage?.({
				type: 'danger',
				title: isBusinessRegistration ? 'Create business account failed' : 'Create user failed',
				content: err instanceof Error ? err.message : 'Unable to create user right now.',
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<>
			<BrowserTitle title={isBusinessRegistration ? 'Create Business Account' : 'Create User'} />
			<main className="py-4">
				<div className="container">
					<div className="row">
						<div className="col-12">
							<div className="mb-4">
								<h1 className="h2 mb-1">{isBusinessRegistration ? 'Create Business Account' : 'Create Account'}</h1>
								<p className="text-muted mb-0">
									{isBusinessRegistration
										? 'Fill in your business details. Your account requires manual admin approval before business features can be used.'
										: 'Fill in the details below to register a new user account.'}
								</p>
							</div>

							<form id="create-user-form" onSubmit={handleSubmit} noValidate>
								<PersonalInfoCard
									idPrefix="create-user"
									formData={formData}
									onChange={handleChange}
									emailHint={isBusinessRegistration
										? 'Used for business login and account notifications. You will need to verify this email.'
										: 'Used for login and notifications. You will need to verify this email.'}
								/>

								{isBusinessRegistration && (
									<div className="card border-0 shadow-sm mb-4">
										<div className="card-header">
											<h5 className="mb-0">
												<i className="bi bi-building me-2"></i>Business Information
											</h5>
										</div>
										<div className="card-body">
											<div className="mb-3">
												<label className="form-label" htmlFor="create-user-company-name">
													<i className="bi bi-shop me-1 text-primary"></i>Company Name
												</label>
												<input
													id="create-user-company-name"
													type="text"
													name="companyName"
													className="form-control"
													placeholder="Enter company name"
													value={formData.companyName}
													onChange={handleChange}
													required
												/>
											</div>

											<div>
												<label className="form-label" htmlFor="create-user-company-description">
													<i className="bi bi-card-text me-1 text-primary"></i>Company Description
												</label>
												<textarea
													id="create-user-company-description"
													name="companyDescription"
													className="form-control"
													rows={4}
													placeholder="Describe your business and offerings"
													value={formData.companyDescription}
													onChange={handleChange}
													required
												/>
												<small className="text-muted">This helps admins review and approve your business account.</small>
											</div>
										</div>
									</div>
								)}

								<PasswordCard
									idPrefix="create-user"
									formData={formData}
									onChange={handleChange}
									layout="columns"
									required
								/>

								<div className="card border-0 shadow-sm mb-4">
									<div className="card-body">
										<div className="d-flex justify-content-between align-items-center">
											<p className="text-muted small mb-0">
												Already have an account?{' '}
												<button
													type="button"
													className="btn btn-link btn-sm p-0 text-decoration-none align-baseline"
													onClick={() => window.dispatchEvent(new CustomEvent(OPEN_LOGIN_MODAL_EVENT_NAME))}
												>
													Login here
												</button>
											</p>
											<button type="submit" className="btn btn-primary" disabled={isSubmitting}>
												{isSubmitting ? (
													<>
														<span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
														Creating...
													</>
												) : (
													<>
														<i className="bi bi-person-plus me-2"></i>{isBusinessRegistration ? 'Submit Business Account' : 'Create Account'}
													</>
												)}
											</button>
										</div>
									</div>
								</div>
							</form>
						</div>
					</div>
				</div>
			</main>
		</>
	);
}

export default CreateUserPage;
