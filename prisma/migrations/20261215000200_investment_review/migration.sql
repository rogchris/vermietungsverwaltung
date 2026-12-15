ALTER TABLE "Property" ADD COLUMN "noInvestmentsConfirmed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "InvestmentDecision" ADD COLUMN "proposed" DECIMAL(16,2);
ALTER TABLE "InvestmentDecision" ADD CHECK (amount IS NULL OR proposed IS NULL);
CREATE OR REPLACE FUNCTION check_investment_amount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE share NUMERIC := COALESCE(NEW.amount, NEW.proposed);
BEGIN
 IF share < 0 OR share > (SELECT amount FROM "Expense" WHERE id=NEW."expenseId") THEN RAISE EXCEPTION 'Invalid investment'; END IF;
 RETURN NEW;
END $$;