from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("calificaciones", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="detallecolumna",
            name="monto",
            field=models.DecimalField(decimal_places=4, default=Decimal("0"), max_digits=18),
        ),
    ]
