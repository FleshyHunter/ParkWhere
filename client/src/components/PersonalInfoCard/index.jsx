export function PersonalInfoCard({ idPrefix, formData, onChange, emailHint }) {
	return (
		<div className="card border-0 shadow-sm mb-4">
			<div className="card-header">
				<h5 className="mb-0">
					<i className="bi bi-person-circle me-2"></i>Personal Information
				</h5>
			</div>
			<div className="card-body">
				<div className="mb-3">
					<label className="form-label" htmlFor={`${idPrefix}-name`}>
						<i className="bi bi-person me-1 text-primary"></i>Full Name
					</label>
					<input
						id={`${idPrefix}-name`}
						type="text"
						name="name"
						className="form-control"
						placeholder="Enter full name"
						value={formData.name}
						onChange={onChange}
						required
					/>
					<small className="text-muted">Your display name in the system</small>
				</div>

				<div className="mb-3">
					<label className="form-label" htmlFor={`${idPrefix}-email`}>
						<i className="bi bi-envelope me-1 text-primary"></i>Email Address
					</label>
					<input
						id={`${idPrefix}-email`}
						type="email"
						name="email"
						className="form-control"
						placeholder="Enter email address"
						value={formData.email}
						onChange={onChange}
						required
					/>
					{emailHint && <small className="text-muted">{emailHint}</small>}
				</div>
			</div>
		</div>
	);
}

export default PersonalInfoCard;
