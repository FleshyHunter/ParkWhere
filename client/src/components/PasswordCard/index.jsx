export function PasswordCard({ idPrefix, formData, onChange, title = 'Set Password', layout, passwordLabel = 'Password', passwordHint, confirmPasswordHint, required = false, children }) {
	const passwordField = (
		<div>
			<label className="form-label" htmlFor={`${idPrefix}-password`}>
				<i className="bi bi-key me-1 text-primary"></i>{passwordLabel}
			</label>
			<input
				id={`${idPrefix}-password`}
				type="password"
				name="password"
				className="form-control"
				placeholder={passwordLabel === 'Password' ? 'Enter password' : 'Enter new password'}
				value={formData.password}
				onChange={onChange}
				required={required}
			/>
			{passwordHint && <small className="text-muted">{passwordHint}</small>}
		</div>
	);

	const confirmField = (
		<div>
			<label className="form-label" htmlFor={`${idPrefix}-confirm-password`}>
				<i className="bi bi-key-fill me-1 text-primary"></i>Confirm Password
			</label>
			<input
				id={`${idPrefix}-confirm-password`}
				type="password"
				name="confirmPassword"
				className="form-control"
				placeholder="Re-enter password"
				value={formData.confirmPassword}
				onChange={onChange}
				required={required}
			/>
			{confirmPasswordHint && <small className="text-muted">{confirmPasswordHint}</small>}
		</div>
	);

	const fields = layout === 'columns' ? (
		<div className="row g-4">
			<div className="col-12 col-md-6">{passwordField}</div>
			<div className="col-12 col-md-6">{confirmField}</div>
		</div>
	) : (
		<>
			<div className="mb-3">{passwordField}</div>
			<div className="mb-3">{confirmField}</div>
		</>
	);

	return (
		<div className="card border-0 shadow-sm mb-4">
			<div className="card-header">
				<h5 className="mb-0">
					<i className="bi bi-shield-lock me-2"></i>{title}
				</h5>
			</div>
			<div className="card-body">
				{fields}
				{children}
			</div>
		</div>
	);
}

export default PasswordCard;
