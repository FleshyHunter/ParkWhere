import { useState } from 'react';
import BrowserTitle from '../components/BrowserTitle';
import userService from '../services/userService';
import { OPEN_LOGIN_MODAL_EVENT_NAME } from '../components/PushNotifications';
import { PersonalInfoCard } from '../components/PersonalInfoCard';
import { PasswordCard } from '../components/PasswordCard';


const initialFormData = {
	name: '',
	email: '',
	password: '',
	confirmPassword: '',
};

function CreateUserPage({ onAddMessage }) {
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
			const result = await userService.register(formData);
			onAddMessage?.({
				type: 'success',
				title: 'Account created',
				content: result?.user?.email
					? `User ${result.user.email} has been created successfully. Please click on the link sent to your email to verify your account.`
					: 'User has been created successfully. Please check your email to verify your account.',
			});
			setFormData(initialFormData);
		} catch (err) {
			onAddMessage?.({
				type: 'danger',
				title: 'Create user failed',
				content: err instanceof Error ? err.message : 'Unable to create user right now.',
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<>
			<BrowserTitle title="Create User" />
			<main className="py-4">
				<div className="container">
					<div className="row">
						<div className="col-12">
							<div className="mb-4">
								<h1 className="h2 mb-1">Create Account</h1>
								<p className="text-muted mb-0">Fill in the details below to register a new user account.</p>
							</div>

							<form id="create-user-form" onSubmit={handleSubmit} noValidate>
								<PersonalInfoCard
									idPrefix="create-user"
									formData={formData}
									onChange={handleChange}
									emailHint="Used for login and notifications. You will need to verify this email."
								/>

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
														<i className="bi bi-person-plus me-2"></i>Create Account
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
