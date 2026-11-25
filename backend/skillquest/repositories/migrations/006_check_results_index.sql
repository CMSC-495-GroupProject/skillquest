-- Quick-check history reads an employee's results newest first.
CREATE INDEX idx_check_results_employee ON check_results (employee_id, created_at);
