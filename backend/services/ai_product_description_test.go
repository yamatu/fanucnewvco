package services

import (
	"strings"
	"testing"

	"fanuc-backend/models"
)

func TestAIProductDescriptionUsesSavedParameters(t *testing.T) {
	product := models.Product{
		TechnicalSpecs: `{"Brand":"SICK","Model / part number":"ZLM1-C1111A10","Weight (kg)":"1.25","Supply voltage":"24 V DC","Bad range":"? 500 ?","Missing":"N/A","Operating temperature":"-20 to 60 °C"}`,
		Attributes: []models.ProductAttribute{
			{AttributeName: "Supply_voltage", AttributeValue: "24 V DC"},
			{AttributeName: "Interface", AttributeValue: "PNP | switching"},
			{AttributeName: "零件号", AttributeValue: "ZLM1-C1111A10"},
		},
	}
	parameters := ProductDescriptionParameters(product)
	if len(parameters) != 3 {
		t.Fatalf("expected three unique technical parameters, got %#v", parameters)
	}
	input := "## Overview\n\nA verified sensor.\n\n- **Brand**: SICK\n- Weight (kg): 1.25\n\n## Technical parameters\n\n| Parameter | Value |\n| --- | --- |\n| Voltage | 999 V |"
	actual := BuildAIProductDescription(input, product)
	for _, unwanted := range []string{"999 V", "1.25", "**Brand**", "ZLM1-C1111A10", "? 500 ?"} {
		if strings.Contains(actual, unwanted) {
			t.Fatalf("unexpected duplicate or unsupported data %q in %s", unwanted, actual)
		}
	}
	for _, wanted := range []string{"## Overview", "| Supply voltage | 24 V DC |", "-20 to 60 °C", "PNP \\| switching"} {
		if !strings.Contains(actual, wanted) {
			t.Fatalf("missing %q in %s", wanted, actual)
		}
	}
	if twice := BuildAIProductDescription(actual, product); twice != actual {
		t.Fatalf("description is not idempotent: %s", twice)
	}
}

func TestAIProductDescriptionOmitsEmptyParameters(t *testing.T) {
	product := models.Product{TechnicalSpecs: `{"Brand":"SICK","Model":"ZLM1-C1111A10"}`}
	actual := BuildAIProductDescription("## Overview\n\nSensor.\n\n## Technical specifications", product)
	if actual != BasicProductDescription(product) {
		t.Fatalf("unexpected empty parameter section: %q", actual)
	}
}
