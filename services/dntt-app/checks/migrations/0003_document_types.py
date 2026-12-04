"""Identity card checks become document checks: passports and criminal
record certificates use the same model. Existing rows are identity cards."""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("checks", "0002_trace"),
    ]

    operations = [
        migrations.RenameModel("IdentityCardCheck", "DocumentCheck"),
        migrations.RenameField("documentcheck", "card_number", "document_number"),
        migrations.AlterField(
            model_name="documentcheck",
            name="document_number",
            field=models.CharField(db_index=True, max_length=30),
        ),
        migrations.AddField(
            model_name="documentcheck",
            name="document_type",
            field=models.CharField(
                choices=[("IDENTITY_CARD", "Identity card"), ("PASSPORT", "Passport"),
                         ("CRIMINAL_RECORD", "Criminal record certificate")],
                default="IDENTITY_CARD", max_length=20),
        ),
        migrations.AlterField(
            model_name="documentcheck",
            name="outcome",
            field=models.CharField(
                choices=[("VALID", "Valid"), ("EXPIRED", "Expired"), ("CANCELLED", "Cancelled"),
                         ("REVOKED", "Revoked"), ("NOT_FOUND", "Not Found"),
                         ("INVALID_NUMBER", "Invalid Number"), ("XROAD_ERROR", "Xroad Error"),
                         ("NETWORK_ERROR", "Network Error")],
                max_length=20),
        ),
    ]
